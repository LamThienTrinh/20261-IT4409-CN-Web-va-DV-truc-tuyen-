const Permission = require("../models/Permission");
const Role = require("../models/Role");
const User = require("../models/User");
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { detail, fail } = require("./http");

const missingPermissions = (codes, ownPermissions) => [...new Set(codes)].filter((code) => !ownPermissions.has(code));
const countUsers = (roleId) => User.countDocuments({ roles: roleId, status: { $ne: "deleted" } });

async function isLastSuperAdmin(user) {
  if (user.status !== "active") return false;
  const role = await Role.findOne({ code: "super-admin" });
  if (!role || !user.roles.some((item) => String(item._id || item) === String(role._id))) return false;
  return await User.countDocuments({ _id: { $ne: user._id }, status: "active", roles: role._id }) === 0;
}

async function checkPermissionList(value, res) {
  if (!Array.isArray(value) || !value.every((code) => typeof code === "string")) {
    fail(res, 400, "VALIDATION_ERROR", "Danh sách quyền không hợp lệ.", [detail("permissions", "INVALID_TYPE", "permissions phải là một mảng mã quyền.")]);
    return null;
  }
  const codes = [...new Set(value)];
  const known = new Set((await Permission.find({ code: { $in: codes } })).map((item) => item.code));
  const unknown = codes.filter((code) => !known.has(code));
  if (unknown.length) {
    fail(res, 400, "PERMISSION_NOT_FOUND", "Có mã quyền không tồn tại.", unknown.map((code) => detail("permissions", "NOT_FOUND", `Quyền '${code}' không tồn tại.`)));
    return null;
  }
  return codes;
}

// Khóa dùng chung trên MongoDB bảo vệ kiểm-tra-rồi-ghi giữa các Vercel instance.
// Lease 90s dài hơn maxDuration 30s của function; khi invocation bị dừng,
// khóa tự có thể được giành lại sau lease, không kẹt vĩnh viễn.
const MUTATION_LEASE_MS = 90_000;
const MUTATION_WAIT_MS = 10_000;
const pendingMutations = new Set();

async function acquireMutationLock() {
  const locks = mongoose.connection.collection("rbac_mutation_locks");
  const owner = randomUUID();
  const deadline = Date.now() + MUTATION_WAIT_MS;
  do {
    const now = new Date();
    try {
      const lock = await locks.findOneAndUpdate(
        { _id: "rbac-mutation", expiresAt: { $lte: now } },
        { $set: { owner, expiresAt: new Date(now.getTime() + MUTATION_LEASE_MS) } },
        { upsert: true, returnDocument: "after", maxTimeMS: 5000 },
      );
      if (lock?.owner === owner) return { locks, owner };
    } catch (error) {
      // _id có unique index: lock đang được giữ thì upsert bị duplicate key.
      if (error.code !== 11000) throw error;
    }
    await delay(50);
  } while (Date.now() < deadline);
  const error = new Error("RBAC_MUTATION_BUSY");
  error.code = "RBAC_MUTATION_BUSY";
  throw error;
}

async function runMutation(work) {
  const { locks, owner } = await acquireMutationLock();
  try { return await work(); }
  finally {
    try { await locks.deleteOne({ _id: "rbac-mutation", owner }, { maxTimeMS: 5000 }); }
    catch (error) { console.error("RBAC lock release failed:", error.name); }
  }
}

async function withRbacMutation(work) {
  const task = runMutation(work);
  pendingMutations.add(task);
  try { return await task; }
  finally { pendingMutations.delete(task); }
}

async function waitForRbacMutations() {
  await Promise.allSettled([...pendingMutations]);
}

module.exports = { missingPermissions, countUsers, isLastSuperAdmin, checkPermissionList, withRbacMutation, waitForRbacMutations };
