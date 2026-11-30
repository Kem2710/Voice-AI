# CD2 V7B – Hiệu suất và responsive

Áp dụng trên V7A + backend V6B. Không ghi đè .env, package.json, package-lock.json hoặc workflow n8n. Bản này đổi cả frontend và backend. Sao lưu trước khi giải nén tại ~/code/CD2, dừng hai dev server; không tắt/xóa PostgreSQL hay n8n.

## Thay đổi
- Tắt Cache Components và Partial Prefetching trong next.config.ts: lựa chọn tương thích cho ứng dụng xác thực client-side. Không tắt dev indicator. Giữ Suspense, loading UI và Link. Đây là đánh đổi với khả năng prerender/prefetch mới; chưa xác nhận Insight biến mất trên Next.js 16.4.6.
- Chia sẻ user đã được AppShell xác thực với trang danh sách admin. Không gọi /auth/me thêm tại ba trang admin; AppShell vẫn xác minh khi chuyển route, backend vẫn kiểm tra từng request.
- GET /calls/directory?q=&status=&page=1: phân trang 15 dòng bằng truy vấn tham số hóa, tìm tên/số điện thoại/#ID, lọc theo trạng thái tổng hợp của lần chạy mới nhất. AccessGuard và giới hạn ownerId được giữ. Không trả payload phân tích. API cũ không thay đổi.
- Ba index B-tree bổ sung trong entity TypeORM, tạo khi synchronize=true (môi trường local hiện tại). Cần migration chính thức khi production. Không sửa/xóa bản ghi. Chưa đo EXPLAIN ANALYZE trên dữ liệu thực.
- Dừng polling nền khi tab ẩn; các tick mới chờ tick trước hoàn tất (trừ thao tác làm mới độc lập). Monitoring giữ chu kỳ cũ. Danh sách cuộc gọi hủy request cũ khi đổi bộ lọc.
- Card list mobile cho cuộc gọi và tài khoản; bảng desktop giữ nguyên. Trang dashboard vẫn dùng API cũ, sẽ tối ưu sau nếu dữ liệu lớn.

## Cài đặt
1. Dừng backend/frontend, sao lưu backend/src, frontend/src, frontend/next.config.ts và pg_dump. Giữ bản sao ở ngoài thư mục dự án. Kiểm tra backup thành công.
2. cd ~/code/CD2 && unzip -o ~/Downloads/CD2-performance-v7b.zip
3. Backend: cd ~/code/CD2/backend && npm run start:dev
4. Frontend: cd ~/code/CD2/frontend && npm run build. Nếu thành công: npm run dev.

## Kiểm thử
- Admin và User: kiểm tra /calls; tìm #8; lọc trạng thái; upload file nhỏ và kiểm tra tự cập nhật. User không thấy cuộc gọi người khác.
- /admin/users ở màn hình 393x852: card có đầy đủ nút, email và số cuộc gọi. Kiểm tra không thể tự khóa/hạ quyền.
- User truy cập /admin/users: 403; Google OAuth vẫn đăng nhập được.
- DevTools Network: mỗi lượt danh sách dùng /calls/directory thay vì /calls + /analyses; tab ẩn không phát sinh tick định kỳ. Kiểm tra Next.js còn Insight hay không.
- Khi có đủ hơn 15 cuộc gọi, kiểm tra trang 2. Không tạo thêm dữ liệu khách thật chỉ để kiểm thử.

## Giới hạn kiểm tra
Đã kiểm tra chuyển đổi cú pháp TypeScript/TSX và parse CSS. Không có PostgreSQL chạy hay node_modules của dự án tại môi trường tạo bản vá; chưa chạy SQL thực, full typecheck, Next.js build, NestJS integration hay đo hiệu suất. Không khẳng định production-ready. Nếu lỗi, dừng hai server, khôi phục source/config từ backup, khởi động lại; các index chỉ là dữ liệu phụ trợ và có thể được đồng bộ lại. Không restore database một cách tự động vì có thể mất cuộc gọi mới.
