const mongoose = require("mongoose");

let connectionPromise;

// Giữ pool nhỏ và dùng chung promise khi nhiều request cold start đồng thời.
async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return mongoose;
  if (!process.env.MONGODB_URI) throw new Error("MISSING_DATABASE_CONFIGURATION");
  if (!connectionPromise) connectionPromise = mongoose.connect(process.env.MONGODB_URI, {
    maxPoolSize: 5,
    minPoolSize: 0,
    maxIdleTimeMS: 30000,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 15000,
    autoIndex: false,
  });
  try { await connectionPromise; return mongoose; }
  finally { connectionPromise = undefined; }
}

module.exports = { connectDatabase };
