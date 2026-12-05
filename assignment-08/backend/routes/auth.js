const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { authenticate } = require("../middleware/auth");
const { fail, detail, checkBody, userView } = require("../utils/http");

const router = express.Router();

router.post("/auth/tokens", async (req, res) => {
  const body = checkBody(req, res, ["grantType", "email", "password"]);
  if (!body) return;
  const details = [];
  if (body.grantType !== "password") details.push(detail("grantType", "UNSUPPORTED", "grantType phải là 'password'."));
  if (typeof body.email !== "string" || !body.email.trim()) details.push(detail("email", "REQUIRED", "Thiếu email."));
  if (typeof body.password !== "string" || !body.password) details.push(detail("password", "REQUIRED", "Thiếu mật khẩu."));
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  const user = await User.findOne({ email: body.email.trim().toLowerCase(), status: { $ne: "deleted" } }).select("+passwordHash");
  const correct = user && await bcrypt.compare(body.password, user.passwordHash);
  if (!correct) return fail(res, 401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
  if (user.status === "locked") return fail(res, 403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.");
  user.lastLoginAt = new Date();
  await user.save();
  const { jwtSecret, accessTokenTtl } = req.app.locals.settings;
  const accessToken = jwt.sign({ sub: String(user._id) }, jwtSecret, { algorithm: "HS256", expiresIn: accessTokenTtl });
  res.set("Cache-Control", "no-store").json({ tokenType: "Bearer", accessToken, expiresIn: accessTokenTtl });
});

router.get("/me", authenticate, (req, res) => {
  res.json({ ...userView(req.user), permissions: [...req.permissions].sort() });
});

module.exports = router;
