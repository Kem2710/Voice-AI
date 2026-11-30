# CD2 V6A — Retry và timeout

Bản cập nhật dành cho V5 (bao gồm V3.1 và V4). Giải nén ở thư mục gốc CD2, không phải backend hoặc frontend. Dừng backend/frontend trước khi sao lưu. Giữ nguyên file .env, database, thư mục uploads, workflow n8n. Đảm bảo không có job đang xử lý trước khi cập nhật nếu có thể.

- TypeORM synchronize hiện tại bổ sung calls.summaryAttempt (int mặc định 0) và calls.summaryStartedAt (nullable). Không cần chỉnh bảng bằng tay trong môi trường local.
- Backend quét trạng thái đang chờ mỗi 15 giây; sau 10 phút không có callback, đánh dấu FAILED (không dừng execution đang chạy bên n8n). Những bản ghi cũ đang chờ cũng áp dụng.
- Mở Cuộc gọi > Chi tiết > Tiến độ phân tích > Thử lại. Chỉ luồng FAILED mới được chạy lại. USER chỉ được thao tác trên dữ liệu của mình; Admin có thể xử lý cuộc gọi cũ.
- Summary callbackUrl chứa query attempt. Workflow Summary gốc đã dùng callbackUrl và thay /result thành /fail để báo lỗi; giữ nguyên query khi báo lỗi. Quality/Complaint/Lead dùng callbackUrl/failUrl với analysisId mới. Không hardcode URL trong n8n. Nếu workflow hiện tại đã chỉnh khác, cần kiểm tra các expression đó.
- Các callback tới muộn sau timeout hoặc tới từ lần chạy đã kết thúc được bỏ qua; không ghi đè kết quả. Thử lại tạo execution mới và có thể sử dụng thêm hạn mức API. Không tự retry.
- Webhook phản hồi chậm hơn 25 giây: backend vẫn chờ callback trong thời hạn 10 phút. Lỗi kết nối/HTTP có thể hiển thị lỗi chung. V6B sẽ bổ sung giám sát và chi tiết lỗi.
- Chỉ sử dụng file ghi âm còn tồn tại trong backend/uploads và có quyền sử dụng. Nếu file gốc đã mất, tải lên cuộc gọi mới.
- Kiểm thử: mở cuộc gọi #8 ở tài khoản sở hữu hoặc Admin, kiểm tra Lead đã lỗi do timeout, bấm Thử lại, đợi callback, kiểm tra luồng khác vẫn giữ kết quả. Kiểm tra Summary riêng bằng một file mới; callback phải giữ query attempt. Kiểm tra USER khác không thể retry dữ liệu không thuộc sở hữu. Không thử trên dữ liệu khách hàng thật khi chưa có quyền.
- Thống kê tổng cuộc gọi dùng trạng thái tổng hợp các luồng mới nhất; hiệu suất luồng Admin đếm các bản ghi analyses (bao gồm lần thử lại). Summary vẫn được lưu riêng.

Đã kiểm tra cú pháp 9 file TS/TSX và 5 assertions trạng thái frontend. Chưa chạy NestJS, Next.js, PostgreSQL và n8n tích hợp trong môi trường này.
