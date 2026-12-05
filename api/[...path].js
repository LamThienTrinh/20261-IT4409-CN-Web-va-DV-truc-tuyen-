const { createApp } = require("../assignment-08/backend/app");
const { connectDatabase } = require("../assignment-08/backend/utils/connection");
const { waitForRbacMutations } = require("../assignment-08/backend/utils/rbac");

// Một module được dùng lại trong các request của cùng Vercel instance.
// Promise dùng chung tránh mở nhiều pool khi các request cold start đồng thời.
let app;

async function getApp() {
  if (!process.env.MONGODB_URI) throw new Error("MISSING_DATABASE_CONFIGURATION");
  if (!app) app = createApp({ publicDir: false });
  await connectDatabase();
  return app;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const expressApp = await getApp();
    // Dynamic route params của Vercel không phải query của API nghiệp vụ.
    // Express tự đọc lại query từ URL gốc (page, limit, q...), không nhận param path.
    if (Object.hasOwn(req, "query")) delete req.query;
    const url = new URL(req.url, "http://vercel.internal");
    if (url.pathname === "/api/health") req.url = `/health${url.search}`;
    await new Promise((resolve) => {
      res.once("finish", resolve);
      res.once("close", resolve);
      expressApp(req, res);
    });
    // Chờ các finally giải phóng khóa MongoDB trước khi invocation kết thúc.
    await waitForRbacMutations();
  } catch (error) {
    console.error("RBAC initialization failed:", error.name);
    if (!res.headersSent) {
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: { code: "SERVICE_UNAVAILABLE", message: "Máy chủ chưa kết nối được cơ sở dữ liệu. Vui lòng thử lại sau." } }));
    }
  }
};
