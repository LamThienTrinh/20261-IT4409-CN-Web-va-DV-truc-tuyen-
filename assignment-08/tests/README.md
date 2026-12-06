# Kiểm thử Assignment 08

Chạy backend và seed trước. Nên dùng database riêng `it4409_rbac_test` khi chạy tự động.

```powershell
node assignment-08/tests/run.mjs
```

Mặc định API là `http://localhost:3001/api/v1`. Bốn tài khoản mẫu dùng email `gv.admin@example.test`, `gv.manager@example.test`, `gv.auditor@example.test`, `gv.member@example.test` và mật khẩu `Demo@2026`. Đây là dữ liệu thử, không phải mật khẩu cá nhân.

Đổi API online hoặc tài khoản qua biến môi trường:

```powershell
$env:API_BASE_URL = 'https://your-backend.example/api/v1'
$env:TEST_ADMIN_EMAIL = 'gv.admin@example.test'
$env:TEST_MANAGER_EMAIL = 'gv.manager@example.test'
$env:TEST_AUDITOR_EMAIL = 'gv.auditor@example.test'
$env:TEST_MEMBER_EMAIL = 'gv.member@example.test'
$env:TEST_PASSWORD = 'Demo@2026'
$env:TEST_CORS_ORIGIN = 'https://your-frontend.example'
$env:TEST_RESULTS_PREFIX = 'online'
node assignment-08/tests/run.mjs
```

Kết quả thật được ghi vào `results/api-results.json` và `results/api-results.txt`. Các file này không chứa JWT, mật khẩu hoặc passwordHash. Mỗi T01–T24 có kết quả tổng hợp riêng; những test cần nhiều request như T13, T15, T17 được đánh giá đạt khi mọi request con đều đạt.

Khi đặt `TEST_RESULTS_PREFIX=online`, kết quả được ghi vào `results/online-results.json` và `results/online-results.txt`, giữ nguyên kết quả local. `TEST_CORS_ORIGIN` phải trùng một origin frontend được cấu hình trong CORS của backend. Có thể đặt `TEST_RESULTS_DIR` nếu cần thư mục kết quả khác.

## Postman

1. Import `IT4409-Assignment-08.postman_collection.json`.
2. Mở collection → Variables. Đặt `baseUrl` và bốn email/mật khẩu theo môi trường cần kiểm tra.
3. Chọn Run collection và chạy toàn bộ request theo thứ tự mặc định.
4. Chụp kết quả Collection Runner sau khi chạy, để thấy môi trường, số test đạt và lỗi nếu có.

Collection tự đăng nhập, tìm ID vai trò và tạo dữ liệu có tiền tố `qa-<runId>`. T15 thu hồi vai trò của tài khoản tạm, không thay đổi tài khoản giảng viên. Cleanup cuối collection xóa mềm các tài khoản tạm và xóa vai trò tạm. Email đã xóa mềm vẫn được giữ để tuân thủ tính duy nhất; mỗi lần chạy dùng runId mới.

Nếu sửa kịch bản, chạy `node assignment-08/tests/build-postman.mjs` để tạo lại collection từ `scenarios.mjs`. Không ghi token vào file kết quả hoặc đưa token vào Git.

Có thể chạy đúng collection qua Newman:

```powershell
npx --yes newman run assignment-08/tests/IT4409-Assignment-08.postman_collection.json --env-var baseUrl=http://localhost:3001/api/v1 --color off
```

Đổi `baseUrl` thành địa chỉ môi trường cần kiểm tra. Không xuất báo cáo JSON thô của Newman để đưa vào Git vì báo cáo đó có thể chứa access token trong request/response.

## Kết quả đã quan sát

Lần kiểm tra ngày 05/12/2026 dùng API local `http://localhost:3002/api/v1` và database kiểm thử riêng. Node runner đạt 24/24 trường hợp bắt buộc, 61/61 request, không có lỗi. Chính collection Postman được chạy tiếp bằng Newman và đạt 61/61 assertions. Đây là kết quả local; cần chạy lại với `baseUrl` online sau khi triển khai.

Các file chứng minh local: `results/api-results.json`, `results/api-results.txt`, `results/newman-console.txt`, `results/newman-summary.json`.

Ngày 06/12/2026, đã chạy lại trên API production `https://www.lamthientrinh256.id.vn/api/v1`, kết nối MongoDB Atlas. Node runner đạt **24/24 tình huống bắt buộc, 61/61 request**. Cùng collection chạy bằng Newman đạt **61/61 assertions**, không có lỗi.

Kết quả online tách riêng tại `results/online-results.json`, `results/online-results.txt`, `results/online-newman-results.json` và `results/online-newman-results.txt`; mỗi file ghi thời điểm và URL thật. Những tài khoản kiểm thử có tiền tố riêng đã được cleanup, không thay đổi quyền của tài khoản chấm bài.

Giao diện production trên Edge đạt **17/17 kiểm tra**, không có lỗi JavaScript: CRUD, bốn vai trò, tự bảo vệ tài khoản, lỗi401/403/409, thu hồi quyền, gán vai trò thành công một phần và mobile390px. Kết quả sanitized: `results/online-ui-results.json`. Số đo thời gian warm API và kích thước body: `results/online-performance.json`; chưa có số đo cold start trong điều kiện nghỉ hơn15 phút.
