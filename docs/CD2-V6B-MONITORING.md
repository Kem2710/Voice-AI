# CD2 V6B
Áp dụng sau V6A.2. Sao lưu source và PostgreSQL trước khi giải nén tại ~/code/CD2. Không ghi đè package.json, .env, workflow.

- Backend dùng TypeORM synchronize hiện tại để thêm bảng summary_runs và analyses.finishedAt. Không bật synchronize ở production.
- Trang /admin/monitoring, API GET /admin/monitoring/health và /admin/monitoring/runs dùng AccessGuard + AdminGuard.
- N8N_HEALTH_URL (tùy chọn trong backend/.env): http://localhost:5678/healthz. Nếu chạy backend trong Docker, dùng địa chỉ nội bộ n8n thích hợp. Không truyền URL từ trình duyệt. Không cần API key n8n.
- Health check chỉ phản ánh HTTP của n8n, không xác nhận workflow hay Gemini. Lịch sử dựa trên PostgreSQL CD2, không phải n8n Executions.
- Summary lịch sử trước V6B đã bị ghi đè không thể khôi phục; chỉ hiển thị trạng thái còn lưu. Thời gian kết thúc cũ không được suy đoán. Các lượt mới được ghi trong giao dịch; timeout là thời điểm phát hiện lỗi, không phải thời điểm n8n dừng.
- Lỗi hiển thị dưới dạng thông báo chung để tránh lộ bí mật/PII từ nhà cung cấp; chi tiết gốc xem trang cuộc gọi hoặc n8n có quyền truy cập.
- Kiểm thử: backend npm run build; frontend npm run build; Admin mở /admin/monitoring, User API 403; thử lọc #8; kiểm tra health; tải audio thử nghiệm mới; xác nhận thời gian hoàn thành; thử lại một luồng lỗi nếu có. Không cố ý thay đổi credential đang hoạt động.
