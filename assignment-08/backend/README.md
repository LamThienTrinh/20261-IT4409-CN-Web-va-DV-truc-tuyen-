# Backend Assignment 08

API REST dùng Node.js 22+, Express 5 và MongoDB/Mongoose. Mọi endpoint nghiệp vụ có tiền tố `/api/v1`. Quyền được lấy lại từ MongoDB ở từng request; JWT chỉ mang `sub` cùng `iat` và `exp`.

## Chạy local

1. Mở terminal tại thư mục `backend`.
2. Chạy `npm ci`.
3. Sao chép `.env.example` thành `.env`.
4. Đặt `MONGODB_URI`, `JWT_SECRET` (tối thiểu 32 ký tự), `SEED_OWNER_PASSWORD`, `SEED_DEMO_PASSWORD` trong `.env`.
5. Chạy `npm run seed` để thêm dữ liệu ban đầu.
6. Chạy `npm start`.

API mặc định: `http://localhost:3001/api/v1`. Health check: `GET /health` trả 200 khi MongoDB đang kết nối, 503 khi mất kết nối. Có thể mở website qua cùng server nếu `SERVE_PUBLIC=true`.

Trong repository, backend tìm website ở `../../public`. Trong gói nộp có hai thư mục `backend/` và `frontend/`, đặt `PUBLIC_DIR=../frontend`. `PUBLIC_DIR` tương đối được tính từ thư mục backend. Frontend và backend có thể chạy khác origin; khai báo đúng origin frontend trong `CORS_ORIGINS` và sửa `API_BASE` phía frontend.

## Dữ liệu seed

Seed có 10 permission, 4 vai trò hệ thống, 1 vai trò tùy chỉnh `tro-giang`, 13 tài khoản ban đầu. Chủ bài là Trịnh Thiên Lam với vai trò `super-admin`. Bốn tài khoản `gv.admin@example.test`, `gv.manager@example.test`, `gv.auditor@example.test`, `gv.member@example.test` lần lượt mang bốn vai trò hệ thống và dùng `SEED_DEMO_PASSWORD`.

Ngoài chủ bài, tất cả dữ liệu mặc định đều là dữ liệu tổng hợp, không đại diện cho các bạn học thật. Để đáp ứng mục dữ liệu thật của đề, nhập thông tin nhóm đã được xác nhận vào bản riêng của `seed-data.example.json` rồi đặt `SEED_DATA_FILE` tới file đó. Có thể dùng mảng user hoặc `{ "users": [...] }`; các trường là `email`, `fullName`, `phone`, `roles` (mảng mã vai trò), `status` và tùy chọn `password`. Không commit file có mật khẩu hoặc dữ liệu riêng chưa được phép công khai.

Seed không xóa collection, không cập nhật mật khẩu, trạng thái hay vai trò của user đã tồn tại. Chạy lại seed không làm mất dữ liệu. Muốn thay đổi tài khoản đã có, dùng API hoặc thao tác quản trị có chủ đích. Không dùng tài khoản mặc định với mật khẩu đã công khai trên bản online; đặt mật khẩu riêng trước khi seed.

## API bắt buộc

| Method | URI sau `/api/v1` | Quyền |
| --- | --- | --- |
| POST | `/auth/tokens` | Công khai |
| GET | `/me` | Đã xác thực |
| GET, POST | `/users` | `users:read`, `users:create` tương ứng |
| GET, PATCH, DELETE | `/users/:userId` | `users:read`, `users:update`, `users:delete` tương ứng |
| GET | `/users/:userId/roles` | `users:read` |
| PUT, DELETE | `/users/:userId/roles/:roleId` | `roles:assign` |
| GET, POST | `/roles` | `roles:read`, `roles:create` tương ứng |
| GET, PATCH, DELETE | `/roles/:roleId` | `roles:read`, `roles:update`, `roles:delete` tương ứng |
| GET, PUT | `/roles/:roleId/permissions` | `roles:read`, `roles:update` tương ứng |
| GET | `/permissions` | `permissions:read` |

Đăng nhập nhận body `{ "grantType": "password", "email": "...", "password": "..." }`. Những endpoint còn lại dùng `Authorization: Bearer <accessToken>`. Tạo mới trả 201 kèm `Location`; xóa, gán và gỡ vai trò trả 204 không body. Lỗi có dạng `{ "error": { "code", "message", "details"? } }`.

Phân trang nhận `page`, `limit` từ 1–100; giới hạn `page` tối đa 1000000 để tránh offset vô hạn. Tìm kiếm `q` có 2–200 ký tự và được thoát regex. `GET /users` hỗ trợ `status`, `roleId`, `sort` (`fullName`, `email`, `createdAt`, `lastLoginAt`); `GET /roles` hỗ trợ `sort` (`name`, `code`, `createdAt`). Có thể dùng `-` và nhiều trường phân cách bằng dấu phẩy. Trường body/query không nằm trong danh sách cho phép bị từ chối.

## Quy tắc dữ liệu và giới hạn

Email và mã vai trò có unique index. Email đã xóa mềm vẫn được giữ duy nhất. Không endpoint nào trả `passwordHash`, `_id` hoặc `__v`. Mật khẩu được băm bcrypt cost 10; mật khẩu mới tối đa 72 byte để không bị bcrypt cắt ngầm. Không có route tạo/sửa/xóa danh mục permission.

`utils/rbac.js` dùng khóa lease chung trên MongoDB để tuần tự hóa các thay đổi vai trò và trạng thái giữa nhiều Vercel instance. Khóa có owner token riêng, được giải phóng trong `finally`, có thời hạn90 giây dài hơn giới hạn function30 giây. Nếu chờ quá10 giây, API trả503 SERVICE_BUSY và Retry-After. Khóa lease phù hợp phạm vi bài tập; hệ thống lớn cần thiết kế transaction và ràng buộc phục hồi đầy đủ. Refresh token, đăng xuất phía server và giới hạn đăng nhập sai là phần mở rộng, chưa triển khai.

## Triển khai

Vercel dùng adapter `api/index.js` ở gốc repo cùng rewrite `/api/v1/*`, không gọi `app.listen`. Đặt `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGINS`, `ACCESS_TOKEN_TTL`, `SERVE_PUBLIC=false` trên Vercel. Kết nối MongoDB được giữ trong pool nhỏ và dùng chung promise giữa các request. Atlas đã seed nên không cần gửi mật khẩu seed lên host. Khi chạy local/hosting Node thông thường, `npm start` vẫn dùng `PORT` và lắng nghe `0.0.0.0`. Không đưa `.env`, URI có mật khẩu hoặc `node_modules` vào repository/gói nộp.

`app.js` xuất `{ createApp }` để kiểm thử độc lập; `server.js` xuất `{ start }`. `createApp({ jwtSecret, accessTokenTtl, origins, publicDir })` cho phép truyền cấu hình test. `seed.js` xuất `seedData()` để seed kết nối test đang mở và `seed()` để đọc `.env`, kết nối rồi đóng kết nối.
