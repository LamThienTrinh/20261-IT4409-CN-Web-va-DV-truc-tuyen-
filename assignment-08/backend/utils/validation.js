const { detail } = require("./http");

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const ROLE_CODE_RE = /^[a-z][a-z0-9-]{2,49}$/;

function cleanUserFields(body, creating = false) {
  const values = {};
  const details = [];
  for (const field of ["email", "fullName"]) {
    if (!creating && !Object.hasOwn(body, field)) continue;
    const raw = body[field];
    if (typeof raw !== "string" || !raw.trim()) {
      details.push(detail(field, raw === undefined || raw === "" ? "REQUIRED" : "INVALID_VALUE", `${field === "email" ? "Email" : "Họ tên"} không được để trống và phải là chuỗi.`));
      continue;
    }
    values[field] = field === "email" ? raw.trim().toLowerCase() : raw.trim();
    if (field === "email" && (!EMAIL_RE.test(values.email) || values.email.length > 254)) details.push(detail(field, "INVALID_VALUE", "Email không đúng định dạng hoặc dài hơn 254 ký tự."));
    if (field === "fullName" && (values.fullName.length < 2 || values.fullName.length > 100)) details.push(detail(field, "INVALID_VALUE", "Họ tên phải có từ 2 đến 100 ký tự."));
  }
  if (Object.hasOwn(body, "phone")) {
    if (body.phone === null || body.phone === "") values.phone = null;
    else if (typeof body.phone !== "string" || !PHONE_RE.test(body.phone.trim())) details.push(detail("phone", "INVALID_VALUE", "Số điện thoại phải theo E.164, ví dụ +84912345678."));
    else values.phone = body.phone.trim();
  }
  if (creating) {
    if (typeof body.password !== "string" || !PASSWORD_RE.test(body.password) || Buffer.byteLength(body.password, "utf8") > 72) {
      details.push(detail("password", body.password ? "WEAK_PASSWORD" : "REQUIRED", "Mật khẩu cần tối thiểu 8 ký tự, có chữ hoa, chữ số, ký tự đặc biệt và không quá 72 byte."));
    }
  }
  if (Object.hasOwn(body, "status")) {
    if (!["active", "locked"].includes(body.status)) details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
    else values.status = body.status;
  }
  return { values, details };
}

function cleanRoleFields(body, creating = false) {
  const values = {};
  const details = [];
  if (creating) {
    if (typeof body.code !== "string" || !ROLE_CODE_RE.test(body.code.trim())) details.push(detail("code", "INVALID_VALUE", "Mã vai trò có 3–50 ký tự thường, số hoặc gạch nối, bắt đầu bằng chữ."));
    else values.code = body.code.trim();
  }
  if (creating || Object.hasOwn(body, "name")) {
    if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100) details.push(detail("name", "INVALID_VALUE", "Tên vai trò phải có từ 2 đến 100 ký tự."));
    else values.name = body.name.trim();
  }
  if (Object.hasOwn(body, "description")) {
    if (body.description !== null && typeof body.description !== "string") details.push(detail("description", "INVALID_TYPE", "Mô tả phải là chuỗi hoặc null."));
    else values.description = body.description?.trim() || null;
  }
  return { values, details };
}

module.exports = { cleanUserFields, cleanRoleFields, PASSWORD_RE };
