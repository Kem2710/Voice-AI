# V7C — Bảo mật nền tảng, bước 1

Áp dụng trên V7B và workflow V6C. Không thêm npm dependency, không thay schema DB, không đổi OAuth, không đổi webhook URL/secret hay workflow. Sao lưu frontend/src, frontend/next.config.ts, backend/src và database trước khi giải nén tại ~/code/CD2. Dừng backend/frontend trước khi cập nhật; giữ Docker. Chạy `node scripts/test-v7c.cjs` từ backend, rồi `npm run build` ở cả hai thư mục. Chạy backend `npm run start:dev` và frontend `npm run dev` để kiểm thử localhost. Không đặt NODE_ENV=production khi kiểm thử OAuth trên HTTP nếu cookie Secure gây lỗi. Kiểm tra production qua HTTPS ở V8/V9.

## Thay đổi
- Security headers cơ bản trên frontend/backend, không bật CSP toàn trang hay HSTS trước khi cấu hình HTTPS. Không dùng Helmet để tránh dependency mới.
- Rate limit theo IP trong một process: 600 request chung/phút, 20 upload/phút, 30 retry/phút; giữ giới hạn auth cũ 12/15 phút. Không tin X-Forwarded-For mặc định. Với reverse proxy, cần cấu hình trust proxy đúng và rate limit tập trung tại V8/V9.
- Upload: extension allowlist, 14 MiB, giới hạn multipart, xác thực trường và dấu hiệu định dạng file; xóa file khi kiểm tra sau upload không hợp lệ. Header check không phải giải mã audio, quét malware, hay kiểm tra có track audio (MP4).
- Validate callback dựa trên bốn responseSchema V6C, bỏ field ngoài schema, kiểm tra điểm Quality và ngày Summary; so sánh webhook secret bằng hash cố định + timingSafeEqual; không đi theo redirect khi gọi webhook n8n.
- Link audio ký mới có hạn 15 phút; link đã ký trước đó còn hiệu lực theo expires cũ. Giữ quyền truy cập theo chủ sở hữu và AdminGuard hiện tại. Không bật public upload.
- Favicon microphone.

## Kiểm thử tích hợp
1. Đăng nhập email và Google; USER mở /admin/monitoring không có dữ liệu. Tạo hai tài khoản test; thử xem cuộc gọi và audio thuộc tài khoản khác, phải bị từ chối. Không dùng dữ liệu thật.
2. Upload một audio MP3/WAV thử nghiệm có quyền sử dụng, chọn 4 flow, kiểm tra V6C và Monitoring. Retry một lỗi thử nghiệm nếu có. Không cố ý gây lỗi trên dữ liệu khách hàng.
3. Chọn file text đổi tên thành .mp3: backend phải từ chối; kiểm tra giới hạn 14 MiB và các trường không hợp lệ. Kiểm tra curl -I http://localhost:3000/favicon.ico trả 200. curl -I http://localhost:3001/ kiểm tra headers.
4. `npm audit --omit=dev` trong mỗi thư mục. Không dùng `npm audit fix --force` tùy tiện. Không gửi token, cookie hay .env.
5. Thay Google Client Secret đã xuất hiện trong ảnh; cập nhật .env và thu hồi khóa cũ. Mật khẩu PostgreSQL cũ cũng cần thay đồng bộ database + các dịch vụ đang dùng, sao lưu trước. Rà soát `git ls-files -- '*env*'` và bảo đảm .env/.env.local, uploads, dump DB, JSON chứa credential không vào Git. Không commit file bí mật.

## Chưa hoàn thành
Không có môi trường NestJS/PostgreSQL/n8n thực tế trong bộ kiểm tra. Unit test dùng mock exception, không thay build/typecheck/kiểm thử tích hợp. Chưa kiểm toán bảo mật đầy đủ, chưa đo tải, chưa migration TypeORM, chưa bật CSP/HSTS, chưa đổi secret hay policy lưu dữ liệu n8n. Trước khi public phải đóng port DB/n8n editor, cấu hình HTTPS, cookies, proxy, migration, backup, chính sách lưu/xóa recording, kiểm tra dependencies. Chỉ dùng audio có quyền xử lý và không đưa dữ liệu thật vào test.
