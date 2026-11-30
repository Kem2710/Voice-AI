# V8A — Docker image thử nghiệm cục bộ (Ubuntu Linux)

Giữ nguyên docker-compose.yml, PostgreSQL, n8n, cơ sở dữ liệu và workflow V6C.
Không đưa .env vào image. Không dùng host networking cho kiến trúc VPS cuối cùng.
Node 22 Debian slim, npm ci theo lockfile. Frontend Next standalone.
NEXT_PUBLIC_API_URL được đóng vào bundle khi build; đổi URL cần build lại.

## 1. Sao lưu và áp dụng
Dừng các lượt phân tích đang chạy trước khi chuyển đổi. Giữ bản sao lưu source,
database, file ghi âm và cấu hình bí mật ở nơi riêng tư. Không gửi các bản backup.
cd ~/code/CD2
cp frontend/next.config.ts "$HOME/next.config.before-v8a.ts"
unzip -o ~/Downloads/CD2-docker-v8a.zip

## 2. Build (không cần dừng dev server)
cd ~/code/CD2
docker build -t cd2-backend:v8a ./backend
docker build --build-arg NEXT_PUBLIC_API_URL=http://localhost:3001 -t cd2-frontend:v8a ./frontend
docker image ls cd2-backend
docker image ls cd2-frontend
Nếu build lỗi, dừng tại đây và gửi log đã che bí mật.

## 3. Chạy thử
Chỉ khi cả hai image đã build thành công: dừng backend và frontend dev bằng Ctrl+C
ở terminal tương ứng. Không dừng hay tạo lại PostgreSQL/n8n.
Kiểm tra backend/.env có DB_HOST=localhost, DB_PORT=5432,
PUBLIC_BACKEND_URL=http://host.docker.internal:3001, FRONTEND_ORIGIN=http://localhost:3000,
OAUTH_BACKEND_ORIGIN=http://localhost:3001 và các webhook URL hiện hành.
Không in giá trị secret. Các biến runtime của backend được đọc từ file cục bộ.
Đảm bảo thư mục backend/uploads là đúng nơi lưu file audio hiện tại.
Nếu thư mục không tồn tại, kiểm tra nơi lưu thực tế trước khi tạo/mount.

cd ~/code/CD2
docker run -d --rm --name cd2-backend-v8a --network host --env-file backend/.env --user "$(id -u):$(id -g)" --mount "type=bind,source=$PWD/backend/uploads,target=/app/uploads" cd2-backend:v8a
docker logs --tail 50 cd2-backend-v8a
docker run -d --rm --name cd2-frontend-v8a --network host -e HOSTNAME=127.0.0.1 cd2-frontend:v8a
docker logs --tail 50 cd2-frontend-v8a
docker ps
curl -I http://localhost:3001/
curl -I http://localhost:3000/

Kiểm thử login, Google OAuth, audio mới, nghe lại audio cũ, bốn workflow và monitoring.
Host networking chỉ dùng để thử nghiệm localhost trên Linux với cấu hình hiện có.
Backend vẫn sử dụng DB thật và synchronize:true; không phải môi trường cách ly.
Không công khai port hoặc cấu hình port forwarding ở giai đoạn này.
Health check chỉ kiểm tra HTTP, không chứng minh toàn bộ dependencies hoạt động.

## 4. Quay lại chế độ dev nếu cần
docker stop cd2-frontend-v8a cd2-backend-v8a
Khởi động lại backend bằng npm run start:dev và frontend bằng npm run dev
ở terminal tương ứng. Nếu cần khôi phục next.config.ts, dùng bản sao lưu.
Không dùng docker compose down -v, docker volume rm hoặc prune --volumes.

## 5. Giới hạn
Chưa chạy Docker build thực tế trong môi trường Ubuntu của bạn.
V8B sẽ chuyển sang bridge network, cấu hình service URL và volumes đầy đủ.
V8C sẽ cấu hình reverse proxy; V8D sao lưu n8n bao gồm khóa mã hóa, DB và audio.
Cần migration thay synchronize:true trước khi public. Cần pin phiên bản n8n thay latest,
xoay vòng secrets đã lộ và kiểm tra các dependency dev trong build.
