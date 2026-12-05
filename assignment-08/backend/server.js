require("dotenv").config({ path: require("node:path").join(__dirname, ".env"), quiet: true });
const mongoose = require("mongoose");
const { createApp } = require("./app");

async function start() {
  if (!process.env.MONGODB_URI) throw new Error("Thiếu MONGODB_URI.");
  const app = createApp();
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  const port = Number(process.env.PORT || 3001);
  const server = app.listen(port, "0.0.0.0", () => console.log(`RBAC API sẵn sàng tại http://localhost:${port}/api/v1`));
  async function stop() {
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  }
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  return server;
}

if (require.main === module) {
  (async () => {
    try { await start(); }
    catch (error) {
      console.error("Không khởi động được backend:", error.name);
      if (["Thiếu MONGODB_URI.", "JWT_SECRET cần ít nhất 32 ký tự. Đặt biến môi trường trước khi chạy server.", "ACCESS_TOKEN_TTL phải là số giây nguyên dương."].includes(error.message)) console.error(error.message);
      process.exitCode = 1;
      await mongoose.disconnect();
    }
  })();
}

module.exports = { start };
