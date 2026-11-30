import Link from "next/link";
import { AlertCircle, ShieldAlert, SearchX } from "lucide-react";

export function LoadingSkeleton({ label = "Đang tải dữ liệu…" }: { label?: string }) {
  return <section className="v7-loading" role="status" aria-live="polite" aria-busy="true">
    <p>{label}</p><div className="v7-skeleton-banner" aria-hidden="true" />
    <div className="v7-skeleton-grid" aria-hidden="true">{[0,1,2,3].map(i => <div key={i} />)}</div>
    <div className="v7-skeleton-panel" aria-hidden="true" />
  </section>;
}
export function StatusPanel({ code, onRetry }: { code: 403 | 404 | 500; onRetry?: () => void }) {
  const info = code === 403 ? { title: "Bạn không có quyền truy cập", text: "Khu vực này dành cho quản trị viên. Hãy quay lại không gian làm việc của bạn.", Icon: ShieldAlert } : code === 404 ? { title: "Không tìm thấy trang", text: "Đường dẫn có thể không còn tồn tại hoặc đã thay đổi.", Icon: SearchX } : { title: "Đã xảy ra lỗi", text: "Không thể hiển thị nội dung lúc này. Bạn có thể thử lại hoặc về trang tổng quan.", Icon: AlertCircle };
  return <section className="v7-status-panel" role="alert"><span className="v7-status-icon"><info.Icon size={32}/></span><span className="v7-status-code">{code}</span><h1>{info.title}</h1><p>{info.text}</p><div className="v7-status-actions"><Link href="/" className="auth-submit">Về tổng quan</Link>{onRetry && <button className="av-button" onClick={onRetry}>Thử lại</button>}</div></section>;
}
