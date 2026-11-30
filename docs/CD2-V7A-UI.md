# CD2 V7A — UI/UX

Áp dụng cho mã nguồn V6B + V6C và bản sửa Suspense. Không ghi đè package.json, lockfile, .env, database, backend hoặc workflow n8n.

- Sửa Dark Mode của form tải lên và các trạng thái màu trên workspace.
- Form tải lên: kéo thả, hiển thị tên/kích thước, bỏ file, giới hạn 14 MiB và danh sách MIME tương thích V6C, khóa gửi trùng trong cùng form, thông báo thành công. Kiểm tra MIME phía trình duyệt không thay thế kiểm tra nội dung file ở server.
- Skeleton xác thực, tổng quan, cuộc gọi, chi tiết, khiếu nại, khách tiềm năng; loading route.
- USER vào /admin hoặc /admin/*: không mount nội dung quản trị, hiển thị 403 UI. Đây không phải HTTP status 403 của Next.js; AdminGuard backend vẫn là lớp bảo mật thực sự.
- Giao diện not-found/error trong route, sidebar cuộn, cải thiện bố cục mobile và bảng cuộn ngang.
- Chưa xử lý Instant Navigation (V7B), chưa đồng bộ giới hạn 14 MiB ở backend (V7C), chưa kiểm tra trình duyệt/thực tế Next.js build.

Cài đặt: dừng frontend (Ctrl+C), sao lưu frontend/src, giải nén tại ~/code/CD2, chạy npm run build từ frontend, sau đó npm run dev. Giữ nguyên backend, n8n và PostgreSQL.

Kiểm thử: 100% zoom, light/dark, 360/768/1280px, tab keyboard, kéo thả audio hợp lệ, audio >14MiB (phải từ chối trước khi upload), không chọn luồng (phải từ chối), upload cả bốn luồng, thử /admin/monitoring bằng USER (403 UI), /khong-ton-tai (404 UI), admin monitoring/profile, Google login, kiểm tra retry.

Không cố tình gây lỗi production để thử 500. Nếu build lỗi, gửi log đã che secret. Không dùng npm audit fix --force.
