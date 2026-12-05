const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Role = require("../models/Role");
const { authenticate, requirePermission } = require("../middleware/auth");
const { missingPermissions, isLastSuperAdmin, withRbacMutation } = require("../utils/rbac");
const { cleanUserFields } = require("../utils/validation");
const { fail, detail, checkBody, isObjectId, parsePaging, parseSort, queryErrors, parseSearch, escapeRegex, pageMeta, userView, roleSummary } = require("../utils/http");

const router = express.Router();
router.use(authenticate);

async function loadUser(req, res, next) {
  const user = isObjectId(req.params.userId)
    ? await User.findOne({ _id: req.params.userId, status: { $ne: "deleted" } }).populate("roles") : null;
  if (!user) return fail(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
  req.target = user;
  next();
}

async function loadRole(req, res, next) {
  const role = isObjectId(req.params.roleId) ? await Role.findById(req.params.roleId) : null;
  if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  req.role = role;
  next();
}

router.get("/", requirePermission("users:read"), async (req, res) => {
  const query = req.query;
  const details = queryErrors(query, ["q", "status", "roleId", "sort", "page", "limit"]);
  const { page, limit } = parsePaging(query, details);
  const sort = parseSort(query.sort ?? "-createdAt", ["fullName", "email", "createdAt", "lastLoginAt"], details);
  const search = parseSearch(query.q, details);
  if (query.status !== undefined && !["active", "locked"].includes(query.status)) details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
  if (query.roleId !== undefined && !isObjectId(query.roleId)) details.push(detail("roleId", "INVALID_VALUE", "roleId phải là ObjectId hợp lệ."));
  if (details.length) return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  const filter = { status: query.status || { $ne: "deleted" } };
  if (query.roleId) filter.roles = query.roleId;
  if (search) {
    const regex = { $regex: escapeRegex(search), $options: "i" };
    filter.$or = [{ fullName: regex }, { email: regex }];
  }
  const [items, totalItems] = await Promise.all([
    User.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit).populate("roles"),
    User.countDocuments(filter),
  ]);
  res.json({ data: items.map(userView), meta: pageMeta(page, limit, totalItems) });
});

router.post("/", requirePermission("users:create"), async (req, res) => {
  const body = checkBody(req, res, ["email", "fullName", "phone", "password", "roleIds"]);
  if (!body) return;
  const { values, details } = cleanUserFields(body, true);
  if (Object.hasOwn(body, "roleIds") && (!Array.isArray(body.roleIds) || !body.roleIds.every(isObjectId))) details.push(detail("roleIds", "INVALID_VALUE", "roleIds phải là mảng ObjectId hợp lệ."));
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  if (Object.hasOwn(body, "roleIds") && !req.permissions.has("roles:assign")) return fail(res, 403, "FORBIDDEN", "Gán vai trò khi tạo người dùng cần quyền roles:assign.");
  return withRbacMutation(async () => {
    const roleIds = [...new Set(body.roleIds || [])];
    const roles = roleIds.length ? await Role.find({ _id: { $in: roleIds } }) : await Role.find({ code: "member" });
    if ((roleIds.length && roles.length !== roleIds.length) || !roles.length) return fail(res, 400, "ROLE_NOT_FOUND", "Có vai trò không tồn tại.");
    const missing = missingPermissions(roles.flatMap((role) => role.permissions), req.permissions);
    if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gán quyền mà bạn không có: ${missing.join(", ")}.`);
    if (await User.exists({ email: values.email })) return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
    const user = await User.create({ ...values, passwordHash: await bcrypt.hash(body.password, 10), roles: roles.map((role) => role._id) });
    await user.populate("roles");
    res.status(201).location(`/api/v1/users/${user._id}`).json(userView(user));
  });
});

router.get("/:userId", requirePermission("users:read"), loadUser, (req, res) => res.json(userView(req.target)));

router.patch("/:userId", requirePermission("users:update"), loadUser, async (req, res) => {
  const body = checkBody(req, res, ["email", "fullName", "phone", "status"]);
  if (!body) return;
  const { values, details } = cleanUserFields(body);
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  return withRbacMutation(async () => {
    const user = await User.findOne({ _id: req.target._id, status: { $ne: "deleted" } }).populate("roles");
    if (!user) return fail(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
    if (values.status === "locked") {
      if (String(user._id) === String(req.user._id)) return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Bạn không thể tự khóa tài khoản của mình.");
      if (await isLastSuperAdmin(user)) return fail(res, 409, "LAST_SUPER_ADMIN", "Phải còn ít nhất một quản trị viên tối cao đang hoạt động.");
    }
    if (values.email && await User.exists({ email: values.email, _id: { $ne: user._id } })) return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
    for (const [field, value] of Object.entries(values)) user[field] = value;
    await user.save();
    res.json(userView(user));
  });
});

router.delete("/:userId", requirePermission("users:delete"), loadUser, async (req, res) => {
  return withRbacMutation(async () => {
    const user = await User.findOne({ _id: req.target._id, status: { $ne: "deleted" } }).populate("roles");
    if (!user) return fail(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
    if (String(user._id) === String(req.user._id)) return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Bạn không thể tự xóa tài khoản của mình.");
    if (await isLastSuperAdmin(user)) return fail(res, 409, "LAST_SUPER_ADMIN", "Phải còn ít nhất một quản trị viên tối cao đang hoạt động.");
    user.status = "deleted";
    await user.save();
    res.status(204).end();
  });
});

router.get("/:userId/roles", requirePermission("users:read"), loadUser, (req, res) => {
  const roles = req.target.roles.filter(Boolean).map(roleSummary);
  res.json({ data: roles, meta: { totalItems: roles.length } });
});

router.put("/:userId/roles/:roleId", requirePermission("roles:assign"), loadUser, loadRole, async (req, res) => {
  const body = checkBody(req, res, []);
  if (!body) return;
  return withRbacMutation(async () => {
    const role = await Role.findById(req.role._id);
    if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
    const missing = missingPermissions(role.permissions, req.permissions);
    if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gán vai trò '${role.code}' vì bạn thiếu quyền: ${missing.join(", ")}.`);
    const result = await User.updateOne({ _id: req.target._id, status: { $ne: "deleted" } }, { $addToSet: { roles: role._id } });
    if (!result.matchedCount) return fail(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
    res.status(204).end();
  });
});

router.delete("/:userId/roles/:roleId", requirePermission("roles:assign"), loadUser, loadRole, async (req, res) => {
  return withRbacMutation(async () => {
    const user = await User.findOne({ _id: req.target._id, status: { $ne: "deleted" } }).populate("roles");
    const role = await Role.findById(req.role._id);
    if (!user) return fail(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
    if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
    if (String(user._id) === String(req.user._id)) return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Bạn không thể tự gỡ vai trò của mình.");
    const missing = missingPermissions(role.permissions, req.permissions);
    if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gỡ vai trò '${role.code}' vì bạn thiếu quyền: ${missing.join(", ")}.`);
    if (role.code === "super-admin" && await isLastSuperAdmin(user)) return fail(res, 409, "LAST_SUPER_ADMIN", "Phải còn ít nhất một quản trị viên tối cao đang hoạt động.");
    await User.updateOne({ _id: user._id }, { $pull: { roles: role._id } });
    res.status(204).end();
  });
});

module.exports = router;
