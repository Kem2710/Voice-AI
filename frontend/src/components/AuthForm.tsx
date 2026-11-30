'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Mic, Eye, EyeOff } from 'lucide-react';
import { login, register, oauthStatus, oauthStart } from '@/lib/auth';

export default function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const signup = mode === 'register';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [providers, setProviders] = useState({ google: false, facebook: false });
  useEffect(() => {
    void oauthStatus().then(setProviders).catch(() => {});
    const result = new URLSearchParams(window.location.search).get('oauth');
    if (result === 'conflict') setError('Email hoặc tài khoản mạng xã hội đã tồn tại. Đăng nhập bằng phương thức cũ rồi liên kết trong Hồ sơ cá nhân.');
    else if (result === 'failed') setError('Không thể xác thực qua mạng xã hội. Kiểm tra cấu hình hoặc thử lại.');
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError('');
    if (signup && password !== confirm) { setError('Mật khẩu xác nhận không khớp.'); return; }
    setBusy(true);
    try {
      if (signup) await register(name, email, password); else await login(email, password);
      window.location.replace('/');
    } catch (e) { setError(e instanceof Error && e.message !== 'Failed to fetch' ? e.message : 'Không kết nối được backend. Kiểm tra Terminal NestJS.'); }
    finally { setBusy(false); }
  }
  return <main className="auth-screen">
    <section className="auth-brand-panel">
      <div className="auth-brand"><span className="brand-mark"><Mic size={26} /></span><div><strong>Voice AI</strong><small>CALL INTELLIGENCE</small></div></div>
      <div className="auth-hero-copy"><p>AI CALL WORKSPACE</p><h1>Hiểu từng cuộc gọi.<br/>Nâng tầm trải nghiệm.</h1><p>Phân tích hội thoại, quản lý khách hàng và khám phá dữ liệu với AI trong một không gian làm việc.</p></div>
      <div className="auth-brand-footer">VOICE AI · CD2</div>
    </section>
    <section className="auth-form-panel"><div className="auth-card">
      <p className="auth-kicker">KHÔNG GIAN LÀM VIỆC</p>
      <h2>{signup ? 'Tạo tài khoản' : 'Chào mừng trở lại'}</h2>
      <p className="auth-subtitle">{signup ? 'Bắt đầu với tài khoản Voice AI của bạn.' : 'Đăng nhập để tiếp tục sử dụng Voice AI.'}</p>
      <form className="auth-form" onSubmit={submit}>
        {signup && <label>Họ và tên<input autoComplete="name" required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="Nhập họ và tên" /></label>}
        <label>Email<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="ban@example.com" /></label>
        <label>Mật khẩu<span className="auth-password"><input type={visible ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'} required minLength={signup ? 10 : 1} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} placeholder={signup ? 'Ít nhất 10 ký tự' : 'Nhập mật khẩu'} /><button type="button" onClick={() => setVisible(v => !v)} aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button></span></label>
        {signup && <label>Xác nhận mật khẩu<input type={visible ? 'text' : 'password'} autoComplete="new-password" required maxLength={128} value={confirm} onChange={e => setConfirm(e.target.value)} /></label>}
        {error && <p role="alert" className="auth-error">{error}</p>}
        <button className="auth-submit" disabled={busy}>{busy ? 'Đang xử lý...' : signup ? 'Đăng ký tài khoản' : 'Đăng nhập'}</button>
      </form>
      <div className="oauth-divider"><span>Hoặc tiếp tục với</span></div>
      <div className="oauth-buttons">
        <button type="button" className="oauth-button" disabled={!providers.google || busy} onClick={() => window.location.assign(oauthStart('google'))}><span className="oauth-google">G</span> Google</button>
        <button type="button" className="oauth-button" disabled={!providers.facebook || busy} onClick={() => window.location.assign(oauthStart('facebook'))}><span className="oauth-facebook">f</span> Facebook</button>
      </div>
      {(!providers.google || !providers.facebook) && <p className="oauth-hint">Nút chưa cấu hình sẽ được bật khi quản trị viên thiết lập OAuth.</p>}
      <p className="auth-switch">{signup ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'} <Link href={signup ? '/login' : '/register'}>{signup ? 'Đăng nhập' : 'Đăng ký ngay'}</Link></p>
    </div></section>
  </main>;
}
