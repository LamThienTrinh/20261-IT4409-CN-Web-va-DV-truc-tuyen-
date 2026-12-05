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
    const url = new URL(req.url, "http://vercel.internal");
    const capturedPath = req.query?.__rbacPath ?? url.searchParams.get("__rbacPath");
    // Dynamic route params của Vercel không phải query của API nghiệp vụ.
    // Express tự đọc lại query từ URL gốc (page, limit, q...), không nhận param path.
    if (Object.hasOwn(req, "query")) delete req.query;
    // Vercel rewrites mọi API vào một function; tham số nội bộ không đi vào query nghiệp vụ.
    if (capturedPath !== null && capturedPath !== undefined) {
      const route = Array.isArray(capturedPath) ? capturedPath.join("/") : String(capturedPath);
      url.searchParams.delete("__rbacPath");
      const pathname = route === "__health" ? "/health" : `/api/v1/${route}`;
      req.url = pathname + (url.searchParams.size ? `?${url.searchParams}` : "");
    }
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
