const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { fail, isObjectId } = require("../utils/http");

async function authenticate(req, res, next) {
  const match = (req.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
  if (!match) return fail(res, 401, "UNAUTHENTICATED", "Thiếu access token. Gửi header Authorization: Bearer <token>.");
  let payload;
  try {
    payload = jwt.verify(match[1], req.app.locals.settings.jwtSecret, { algorithms: ["HS256"] });
  } catch (error) {
    return error.name === "TokenExpiredError"
      ? fail(res, 401, "TOKEN_EXPIRED", "Access token đã hết hạn. Vui lòng đăng nhập lại.")
      : fail(res, 401, "INVALID_TOKEN", "Access token không hợp lệ.");
  }
  if (!payload || !isObjectId(payload.sub)) return fail(res, 401, "INVALID_TOKEN", "Access token không hợp lệ.");
  const user = await User.findById(payload.sub).populate("roles");
  if (!user || user.status !== "active") return fail(res, 401, "INVALID_TOKEN", "Phiên đăng nhập không còn hiệu lực.");
  req.user = user;
  // Tra lại CSDL ở mỗi request: token cũ không giữ được quyền đã bị thu hồi.
  req.permissions = new Set(user.roles.filter(Boolean).flatMap((role) => role.permissions));
  next();
}

function requirePermission(...codes) {
  return (req, res, next) => {
    const missing = codes.filter((code) => !req.permissions.has(code));
    if (missing.length) return fail(res, 403, "FORBIDDEN", `Bạn không có quyền thực hiện thao tác này (cần: ${missing.join(", ")}).`);
    next();
  };
}

module.exports = { authenticate, requirePermission };
