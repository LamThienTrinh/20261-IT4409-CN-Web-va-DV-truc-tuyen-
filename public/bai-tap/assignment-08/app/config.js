// Chỉ đổi apiBaseUrl để dùng backend khác hoặc mock server của giảng viên.
// Ví dụ khi tách frontend/backend: "https://your-backend.example/api/v1".
window.RBAC_CONFIG = Object.assign({
  apiBaseUrl: ["localhost", "127.0.0.1"].includes(window.location.hostname)
    ? `http://${window.location.hostname}:3001/api/v1`
    : `${window.location.origin}/api/v1`
}, window.RBAC_CONFIG || {});
