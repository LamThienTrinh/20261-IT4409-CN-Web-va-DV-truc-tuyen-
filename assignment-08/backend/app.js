const path = require("node:path");
const fs = require("node:fs");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const { fail, detail } = require("./utils/http");

function createApp(options = {}) {
  const jwtSecret = options.jwtSecret ?? process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) throw new Error("JWT_SECRET cần ít nhất 32 ký tự. Đặt biến môi trường trước khi chạy server.");
  const accessTokenTtl = Number(options.accessTokenTtl ?? process.env.ACCESS_TOKEN_TTL ?? 3600);
  if (!Number.isInteger(accessTokenTtl) || accessTokenTtl < 1) throw new Error("ACCESS_TOKEN_TTL phải là số giây nguyên dương.");
  const origins = options.origins ?? (process.env.CORS_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean);
  const app = express();
  app.disable("x-powered-by");
  app.set("query parser", "simple");
  app.locals.settings = { jwtSecret, accessTokenTtl };
  app.use(cors({
    origin: (origin, callback) => callback(null, !origin || origins.includes(origin)),
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    exposedHeaders: ["Location"],
  }));
  app.use(express.json({ limit: "100kb", strict: false }));
  app.use("/api/v1", (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  app.get("/health", (req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({ status: connected ? "ok" : "unavailable", database: connected ? "connected" : "disconnected" });
  });
  app.use("/api/v1", require("./routes/auth"));
  app.use("/api/v1/users", require("./routes/users"));
  app.use("/api/v1/roles", require("./routes/roles"));
  app.use("/api/v1/permissions", require("./routes/permissions"));
  app.use("/api", (req, res) => fail(res, 404, "ENDPOINT_NOT_FOUND", "Không tìm thấy endpoint."));
  const configuredPublic = process.env.PUBLIC_DIR ? path.resolve(__dirname, process.env.PUBLIC_DIR) : path.resolve(__dirname, "../../public");
  const publicDir = options.publicDir ?? (process.env.SERVE_PUBLIC === "false" ? null : configuredPublic);
  if (publicDir && fs.existsSync(publicDir)) app.use(express.static(publicDir));
  app.use((req, res) => fail(res, 404, "ENDPOINT_NOT_FOUND", "Không tìm thấy endpoint."));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === "entity.parse.failed") return fail(res, 400, "MALFORMED_JSON", "Body không phải JSON hợp lệ.");
    if (error.type === "entity.too.large") return fail(res, 400, "VALIDATION_ERROR", "Body không được vượt quá 100 KB.");
    if (error.code === "RBAC_MUTATION_BUSY") {
      res.set("Retry-After", "2");
      return fail(res, 503, "SERVICE_BUSY", "Đang có thao tác thay đổi dữ liệu khác. Vui lòng thử lại sau.");
    }
    if (error.name === "ValidationError") {
      const details = Object.values(error.errors).map((item) => detail(item.path, item.kind === "required" ? "REQUIRED" : "INVALID_VALUE", "Giá trị trường không hợp lệ."));
      return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
    }
    if (error.code === 11000) {
      if (error.keyPattern?.email || error.keyValue?.email) return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
      if (error.keyPattern?.code || error.keyValue?.code) return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
    }
    // Không ghi URI, mật khẩu hay token trong log hoặc response.
    console.error("API error:", error.name, error.code ?? "UNKNOWN");
    return fail(res, 500, "INTERNAL_ERROR", "Đã có lỗi phía server. Vui lòng thử lại sau.");
  });
  return app;
}

module.exports = { createApp };
