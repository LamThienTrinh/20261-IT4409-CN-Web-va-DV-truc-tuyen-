const express = require("express");
const Role = require("../models/Role");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { checkPermissionList, countUsers, missingPermissions, withRbacMutation } = require("../utils/rbac");
const { cleanRoleFields } = require("../utils/validation");
const { fail, checkBody, isObjectId, parsePaging, parseSort, queryErrors, parseSearch, escapeRegex, pageMeta, roleView, permissionView } = require("../utils/http");

const router = express.Router();
router.use(authenticate);

async function loadRole(req, res, next) {
  const role = isObjectId(req.params.roleId) ? await Role.findById(req.params.roleId) : null;
  if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  req.role = role;
  next();
}

router.get("/", requirePermission("roles:read"), async (req, res) => {
  const query = req.query;
  const details = queryErrors(query, ["q", "page", "limit", "sort"]);
  const { page, limit } = parsePaging(query, details);
  const sort = parseSort(query.sort ?? "name", ["name", "code", "createdAt"], details);
  const search = parseSearch(query.q, details);
  if (details.length) return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  const filter = search ? { $or: [{ name: { $regex: escapeRegex(search), $options: "i" } }, { code: { $regex: escapeRegex(search), $options: "i" } }] } : {};
  const [roles, totalItems] = await Promise.all([
    Role.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit), Role.countDocuments(filter),
  ]);
  const counts = await Promise.all(roles.map((role) => countUsers(role._id)));
  res.json({ data: roles.map((role, index) => roleView(role, counts[index])), meta: pageMeta(page, limit, totalItems) });
});

router.post("/", requirePermission("roles:create"), async (req, res) => {
  const body = checkBody(req, res, ["code", "name", "description", "permissions"]);
  if (!body) return;
  const { values, details } = cleanRoleFields(body, true);
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  const permissions = await checkPermissionList(Object.hasOwn(body, "permissions") ? body.permissions : [], res);
  if (!permissions) return;
  const missing = missingPermissions(permissions, req.permissions);
  if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể cấp quyền mà bạn không có: ${missing.join(", ")}.`);
  return withRbacMutation(async () => {
    if (await Role.exists({ code: values.code })) return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
    const role = await Role.create({ ...values, permissions, isSystem: false });
    res.status(201).location(`/api/v1/roles/${role._id}`).json(roleView(role, 0));
  });
});

router.get("/:roleId", requirePermission("roles:read"), loadRole, async (req, res) => {
  res.json(roleView(req.role, await countUsers(req.role._id)));
});

router.patch("/:roleId", requirePermission("roles:update"), loadRole, async (req, res) => {
  const body = checkBody(req, res, ["name", "description"]);
  if (!body) return;
  const { values, details } = cleanRoleFields(body);
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  return withRbacMutation(async () => {
    const role = await Role.findById(req.role._id);
    if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
    for (const [field, value] of Object.entries(values)) role[field] = value;
    await role.save();
    res.json(roleView(role, await countUsers(role._id)));
  });
});

router.delete("/:roleId", requirePermission("roles:delete"), loadRole, async (req, res) => {
  return withRbacMutation(async () => {
    const role = await Role.findById(req.role._id);
    if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
    if (role.isSystem) return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Không thể xóa vai trò hệ thống.");
    if (await countUsers(role._id)) return fail(res, 409, "ROLE_IN_USE", "Vai trò đang được gán cho người dùng. Hãy gỡ vai trò trước khi xóa.");
    await role.deleteOne();
    res.status(204).end();
  });
});

router.get("/:roleId/permissions", requirePermission("roles:read"), loadRole, async (req, res) => {
  const permissions = await Permission.find({ code: { $in: req.role.permissions } }).sort({ resource: 1, code: 1 });
  res.json({ data: permissions.map(permissionView), meta: { totalItems: permissions.length } });
});

router.put("/:roleId/permissions", requirePermission("roles:update"), loadRole, async (req, res) => {
  const body = checkBody(req, res, ["permissions"]);
  if (!body) return;
  const permissions = await checkPermissionList(body.permissions, res);
  if (!permissions) return;
  return withRbacMutation(async () => {
    const role = await Role.findById(req.role._id);
    if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
    if (role.isSystem) return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Không thể thay đổi bộ quyền của vai trò hệ thống.");
    const before = new Set(role.permissions);
    const after = new Set(permissions);
    const changed = [...before].filter((code) => !after.has(code)).concat([...after].filter((code) => !before.has(code)));
    const missing = missingPermissions(changed, req.permissions);
    if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể thêm hoặc bớt quyền mà bạn không có: ${missing.join(", ")}.`);
    role.permissions = permissions;
    await role.save();
    res.json(roleView(role, await countUsers(role._id)));
  });
});

module.exports = router;
