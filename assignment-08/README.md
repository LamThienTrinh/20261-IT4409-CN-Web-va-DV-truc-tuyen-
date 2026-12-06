# Assignment 08 – Fullstack RBAC

Ứng dụng React CDN, Axios, Express và MongoDB/Mongoose theo đề Ex3 Fullstack RBAC, IT4409.

Bản online: https://www.lamthientrinh256.id.vn/bai-tap/assignment-08/app/ . API cùng origin tại `/api/v1`, kết nối MongoDB Atlas; trạng thái kết nối tại `/health`.

## Chạy trên Windows

Mở PowerShell tại thư mục gốc repository. Cần Node.js 22 trở lên và MongoDB local hoặc Atlas.

1. Lưu `MONGODB_URI` của Atlas trong `atlas-credentials.env` ở thư mục gốc. Chọn database `it4409_rbac`.
2. Chạy `./assignment-08/setup.ps1 -Seed`. Script tạo `.env` riêng, cài dependency theo lockfile và seed dữ liệu không xóa database hiện có.
3. Chạy `./assignment-08/start.ps1`.
4. Mở `http://localhost:3001/bai-tap/assignment-08/`.

Nếu dùng MongoDB trên máy, chạy setup lần đầu với `-Database Local -Seed`. Khi muốn đổi DB sau đó, sửa `MONGODB_URI` trong `backend/.env` rồi chạy `npm run seed` tại thư mục backend. Script setup giữ nguyên `.env` đã có.

## Tài khoản thực hành

- Chủ bài: `lam.tt235359@sis.hust.edu.vn`, mật khẩu là `SEED_OWNER_PASSWORD` trong file `.env` riêng.
- Bốn tài khoản chấm bài: `gv.admin@example.test`, `gv.manager@example.test`, `gv.auditor@example.test`, `gv.member@example.test`; mật khẩu là `SEED_DEMO_PASSWORD`.
- Các tài khoản `example.test` là dữ liệu tổng hợp để kiểm thử. Cần thay bằng thông tin thành viên nhóm và bạn cùng lớp đã được xác nhận trước khi nộp. Có thể dùng `SEED_DATA_FILE` như hướng dẫn backend.

## Kiểm thử

Thư mục `tests/` chứa Node runner và Postman collection. Xem `tests/README.md` để chạy T01–T24 và các kiểm tra bổ sung. Nên dùng database local riêng `it4409_rbac_test` để kiểm thử các thao tác khóa, xóa và thu hồi quyền.

## Triển khai

Dự án dùng Vercel hiện có của website môn học. `vercel.json` giữ đầu ra tĩnh `public/`, rewrite `/api/v1/*` vào `api/index.js` để chạy Express và kết nối MongoDB Atlas. Khai báo `MONGODB_URI`, `JWT_SECRET`, `ACCESS_TOKEN_TTL`, `CORS_ORIGINS`, `SERVE_PUBLIC=false` trong Environment Variables của project Vercel. Push lên `main` kích hoạt deploy tự động. Không cần tạo tài khoản hosting khác.

API gốc: `/api/v1`. Chỉ đổi `RBAC_CONFIG.apiBaseUrl` để frontend dùng backend khác đúng đặc tả. Thông tin kết nối database chỉ nằm ở backend.

## Thành phần

- `backend/`: model, middleware xác thực/phân quyền, các route API và seed.
- `../public/bai-tap/assignment-08/app/`: frontend React.
- `tests/`: collection và runner.
- `setup.ps1`, `start.ps1`: lệnh chạy trên Windows.

Báo cáo Word có khung ảnh S00–S19 và hướng dẫn chụp. Những mục trải nghiệm cá nhân, thời gian thực hiện và tự đánh giá do sinh viên tự điền. Phần khai báo AI nêu vai trò PM, thiết kế cấu trúc và API của sinh viên; Codex hỗ trợ triển khai, sửa lỗi, kiểm thử và soạn báo cáo.
