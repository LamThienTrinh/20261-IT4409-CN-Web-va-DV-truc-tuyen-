const mongoose = require("mongoose");

function fail(res, status, code, message, details) {
  const error = { code, message };
  if (details?.length) error.details = details;
  return res.status(status).json({ error });
}

const detail = (field, issue, message) => ({ field, issue, message });
const isObjectId = (id) => typeof id === "string" && /^[a-fA-F0-9]{24}$/.test(id) && mongoose.isValidObjectId(id);
const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function notAllowedFields(body, allowed) {
  if (!isPlainObject(body)) return [detail("body", "INVALID_TYPE", "Body phải là một đối tượng JSON.")];
  return Object.keys(body).filter((key) => !allowed.includes(key))
    .map((key) => detail(key, "FIELD_NOT_ALLOWED", `Trường '${key}' không được phép gửi lên endpoint này.`));
}

function checkBody(req, res, allowed) {
  const body = req.body === undefined ? {} : req.body;
  const errors = notAllowedFields(body, allowed);
  if (errors.length) {
    fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", errors);
    return null;
  }
  return body;
}

function parsePaging(query, details) {
  const integer = (raw, fallback) => raw === undefined ? fallback : typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : NaN;
  const page = integer(query.page, 1);
  const limit = integer(query.limit, 10);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000) details.push(detail("page", "INVALID_VALUE", "page phải là số nguyên từ 1 đến 1000000."));
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) details.push(detail("limit", "OUT_OF_RANGE", "limit phải là số nguyên trong khoảng 1–100."));
  return { page, limit };
}

function parseSort(raw, allowed, details) {
  if (typeof raw !== "string" || !raw.trim()) {
    details.push(detail("sort", "INVALID_VALUE", "sort phải là tên trường được phép sắp xếp."));
    return {};
  }
  const sort = {};
  for (const part of raw.split(",").map((value) => value.trim())) {
    const field = part.replace(/^-/, "");
    if (!allowed.includes(field)) details.push(detail("sort", "FIELD_NOT_SORTABLE", `Không sắp xếp được theo '${field}'.`));
    else sort[field] = part.startsWith("-") ? -1 : 1;
  }
  return sort;
}

function queryErrors(query, allowed) {
  return Object.keys(query).filter((key) => !allowed.includes(key))
    .map((key) => detail(key, "FIELD_NOT_ALLOWED", `Tham số '${key}' không được hỗ trợ.`));
}

function parseSearch(raw, details) {
  if (raw === undefined) return "";
  if (typeof raw !== "string" || raw.trim().length < 2 || raw.trim().length > 200) {
    details.push(detail("q", "INVALID_VALUE", "q phải có từ 2 đến 200 ký tự."));
    return "";
  }
  return raw.trim();
}

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pageMeta = (page, limit, totalItems) => ({ page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)) });
const roleSummary = (role) => ({ id: String(role._id), code: role.code, name: role.name });
const permissionView = (permission) => ({ code: permission.code, resource: permission.resource, action: permission.action, description: permission.description });

function userView(user) {
  return {
    id: String(user._id), email: user.email, fullName: user.fullName,
    phone: user.phone ?? null, status: user.status,
    roles: (user.roles || []).filter((role) => role?.code).map(roleSummary),
    lastLoginAt: user.lastLoginAt ?? null, createdAt: user.createdAt, updatedAt: user.updatedAt,
  };
}

function roleView(role, userCount) {
  return {
    id: String(role._id), code: role.code, name: role.name, description: role.description,
    isSystem: role.isSystem, permissions: [...role.permissions], userCount,
    createdAt: role.createdAt, updatedAt: role.updatedAt,
  };
}

module.exports = { fail, detail, isObjectId, isPlainObject, notAllowedFields, checkBody, parsePaging, parseSort, queryErrors, parseSearch, escapeRegex, pageMeta, roleSummary, permissionView, userView, roleView };
