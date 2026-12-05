require("dotenv").config({ path: require("node:path").join(__dirname, ".env"), quiet: true });
const fs = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");
const { PASSWORD_RE, cleanUserFields } = require("./utils/validation");

const PERMISSIONS = [
  ["users:read", "Xem danh sách và chi tiết người dùng"],
  ["users:create", "Tạo người dùng"],
  ["users:update", "Sửa thông tin, khóa/mở khóa người dùng"],
  ["users:delete", "Xóa người dùng"],
  ["roles:read", "Xem vai trò và quyền của vai trò"],
  ["roles:create", "Tạo vai trò"],
  ["roles:update", "Sửa vai trò, thay bộ quyền của vai trò"],
  ["roles:delete", "Xóa vai trò"],
  ["roles:assign", "Gán / gỡ vai trò cho người dùng"],
  ["permissions:read", "Xem danh mục quyền"],
].map(([code, description]) => ({ code, resource: code.split(":")[0], action: code.split(":")[1], description }));

const ROLES = [
  { code: "super-admin", name: "Quản trị viên tối cao", isSystem: true, permissions: PERMISSIONS.map((permission) => permission.code) },
  { code: "user-manager", name: "Quản lý người dùng", isSystem: true, permissions: ["users:read", "users:create", "users:update", "roles:read", "roles:assign", "permissions:read"] },
  { code: "auditor", name: "Kiểm toán viên", isSystem: true, permissions: ["users:read", "roles:read", "permissions:read"] },
  { code: "member", name: "Thành viên", isSystem: true, permissions: [] },
  { code: "tro-giang", name: "Trợ giảng", description: "Vai trò tùy chỉnh để xem danh sách người dùng và vai trò.", isSystem: false, permissions: ["users:read", "roles:read"] },
];

// Ngoài chủ bài, các bản ghi dưới đây là dữ liệu tổng hợp để kiểm thử.
// Thay/bổ sung bằng thông tin nhóm đã được xác nhận qua SEED_DATA_FILE.
const USERS = [
  { email: "lam.tt235359@sis.hust.edu.vn", fullName: "Trịnh Thiên Lam", roles: ["super-admin"], owner: true },
  { email: "gv.admin@example.test", fullName: "Giảng viên thử quyền quản trị", roles: ["super-admin"] },
  { email: "gv.manager@example.test", fullName: "Giảng viên thử quyền quản lý", roles: ["user-manager"] },
  { email: "gv.auditor@example.test", fullName: "Giảng viên thử quyền kiểm toán", roles: ["auditor"] },
  { email: "gv.member@example.test", fullName: "Giảng viên thử quyền thành viên", roles: ["member"] },
  { email: "nguyen.an@example.test", fullName: "Nguyễn An (dữ liệu mẫu)", roles: ["member"] },
  { email: "nguyen.binh@example.test", fullName: "Nguyễn Bình (dữ liệu mẫu)", roles: ["member"] },
  { email: "tran.chi@example.test", fullName: "Trần Chi (dữ liệu mẫu)", roles: ["auditor"] },
  { email: "le.dung@example.test", fullName: "Lê Dũng (dữ liệu mẫu)", roles: ["member", "tro-giang"] },
  { email: "pham.giang@example.test", fullName: "Phạm Giang (dữ liệu mẫu)", roles: ["user-manager"] },
  { email: "do.ha@example.test", fullName: "Đỗ Hà (dữ liệu mẫu)", roles: ["member"] },
  { email: "vu.linh@example.test", fullName: "Vũ Linh (dữ liệu mẫu)", roles: ["member"] },
  { email: "hoang.minh@example.test", fullName: "Hoàng Minh (dữ liệu mẫu)", roles: ["member"], status: "locked" },
];

async function readUsers(file) {
  if (!file) return USERS;
  const custom = JSON.parse(await fs.readFile(path.resolve(__dirname, file), "utf8"));
  const extra = Array.isArray(custom) ? custom : custom.users;
  if (!Array.isArray(extra)) throw new Error("SEED_DATA_FILE phải là mảng user hoặc đối tượng có mảng users.");
  const byEmail = new Map(USERS.map((user) => [user.email, user]));
  for (const user of extra) {
    if (typeof user.email !== "string") throw new Error("Mỗi user trong SEED_DATA_FILE phải có email.");
    const email = user.email.trim().toLowerCase();
    byEmail.set(email, { ...byEmail.get(email), ...user, email });
  }
  return [...byEmail.values()];
}

async function seedData(options = {}) {
  const ownerPassword = options.ownerPassword ?? process.env.SEED_OWNER_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD;
  const demoPassword = options.demoPassword ?? process.env.SEED_DEMO_PASSWORD;
  const users = await readUsers(options.dataFile ?? process.env.SEED_DATA_FILE);
  const prepared = [];
  // Kiểm tra toàn bộ đầu vào trước khi ghi dữ liệu.
  for (const [index, user] of users.entries()) {
    const password = user.password ?? (user.owner ? ownerPassword : demoPassword);
    const exists = await User.exists({ email: user.email });
    if (!exists && (typeof password !== "string" || !PASSWORD_RE.test(password))) throw new Error("Cần đặt SEED_OWNER_PASSWORD và SEED_DEMO_PASSWORD đủ mạnh trước khi seed tài khoản mới.");
    const { values, details } = cleanUserFields({ ...user, password: password || "Existing@2026" }, true);
    if (details.length) throw new Error(`Dữ liệu seed user thứ ${index + 1} không hợp lệ: ${details.map((item) => item.field).join(", ")}.`);
    const roleCodes = user.roles ?? ["member"];
    if (!Array.isArray(roleCodes) || roleCodes.some((code) => !ROLES.some((role) => role.code === code))) throw new Error(`Vai trò của user thứ ${index + 1} không tồn tại trong seed.`);
    if (user.status && !["active", "locked"].includes(user.status)) throw new Error(`Trạng thái user thứ ${index + 1} không hợp lệ.`);
    prepared.push({ values, password, exists, roleCodes, status: user.status || "active", index });
  }
  await Promise.all([Permission.init(), Role.init(), User.init()]);
  for (const permission of PERMISSIONS) await Permission.updateOne({ code: permission.code }, { $set: permission }, { upsert: true, runValidators: true });
  for (const role of ROLES) await Role.updateOne({ code: role.code }, { $setOnInsert: role }, { upsert: true, runValidators: true });
  const roles = await Role.find({ code: { $in: ROLES.map((role) => role.code) } });
  const roleIds = new Map(roles.map((role) => [role.code, role._id]));
  let created = 0;
  const timestamp = Date.now();
  for (const user of prepared) {
    if (user.exists) continue;
    const date = new Date(timestamp - user.index * 1000);
    await User.create({
      ...user.values, passwordHash: await bcrypt.hash(user.password, 10),
      roles: user.roleCodes.map((code) => roleIds.get(code)), status: user.status,
      createdAt: date, updatedAt: date,
    });
    created += 1;
  }
  return { permissions: PERMISSIONS.length, roles: roles.length, usersCreated: created, usersTotal: await User.countDocuments({ status: { $ne: "deleted" } }) };
}

async function seed() {
  if (!process.env.MONGODB_URI) throw new Error("Thiếu MONGODB_URI.");
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  try {
    const result = await seedData();
    console.log(`Seed hoàn tất: ${result.permissions} quyền, ${result.roles} vai trò, tạo mới ${result.usersCreated} người dùng, tổng ${result.usersTotal} người dùng chưa xóa.`);
    console.log("Seed không xóa dữ liệu và không đổi mật khẩu/tài khoản đã tồn tại.");
    return result;
  } finally { await mongoose.disconnect(); }
}

if (require.main === module) {
  (async () => {
    try { await seed(); }
    catch (error) {
      console.error("Seed thất bại:", error.name);
      // Chỉ in thông điệp lỗi do seed kiểm soát, tránh lộ connection string.
      if (error.name === "Error") console.error(error.message);
      process.exitCode = 1;
      await mongoose.disconnect();
    }
  })();
}

module.exports = { seed, seedData, PERMISSIONS, ROLES, USERS };
