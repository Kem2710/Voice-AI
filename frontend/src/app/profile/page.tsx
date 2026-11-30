'use client';

import { useEffect, useState, type FormEvent, type ChangeEvent } from 'react';
import { Camera, ShieldCheck, UserRound, Monitor, LogOut } from 'lucide-react';
import { AuthError, getMe, updateProfile, changePassword, listSessions, revokeSession, logoutAll, oauthStatus, oauthConnected, oauthLink, type OAuthProvider, type User, type Session } from '@/lib/auth';

const date = (value: string | null) => value ? new Date(value).toLocaleString('vi-VN') : 'Không có thông tin';
const message = (e: unknown) => e instanceof Error ? e.message : 'Thao tác không thành công.';

async function avatarFromFile(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không thể xử lý ảnh.');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 192, 192);
    const side = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 192, 192);
    const result = canvas.toDataURL('image/jpeg', 0.8);
    if (result.length > 80023 || !result.startsWith('data:image/jpeg;base64,')) throw new Error('Không thể nén ảnh. Hãy chọn ảnh khác.');
    return result;
  } finally { URL.revokeObjectURL(url); }
}

export default function ProfilePage() {
  const [user, setUser] = useState<User | null>(null);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [providers, setProviders] = useState({google:false, facebook:false});
  const [connected, setConnected] = useState<OAuthProvider[]>([]);
  const [linkPassword, setLinkPassword] = useState('');
  useEffect(() => {
    void oauthStatus().then(setProviders).catch(() => {});
    void oauthConnected().then(setConnected).catch(() => {});
    if (new URLSearchParams(window.location.search).get('oauth') === 'linked') setNotice('Đã liên kết phương thức đăng nhập.');
  }, []);
  function linkProvider(provider: OAuthProvider) {
    if (!linkPassword) { setError('Nhập mật khẩu hiện tại để liên kết tài khoản.'); return; }
    void run(async () => { const result = await oauthLink(provider, linkPassword); window.location.assign(result.url); });
  }
  function fail(e: unknown) { if (e instanceof AuthError && e.status === 401) window.location.replace('/login'); else setError(message(e)); }
  useEffect(() => {
    let active = true;
    Promise.all([getMe(), listSessions()]).then(([u, items]) => {
      if (!active) return; setUser(u); setName(u.name); setAvatar(u.avatar ?? null); setSessions(items);
    }).catch(e => { if (active) { if (e instanceof AuthError && e.status === 401) window.location.replace('/login'); else setError(message(e)); } });
    return () => { active = false; };
  }, []);
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch(e) { fail(e); } finally { setBusy(false); }
  }
  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = '';
    if (file) await run(async () => { setAvatar(await avatarFromFile(file)); setNotice('Ảnh đã chọn. Nhấn Lưu thay đổi để cập nhật.'); });
  }
  function save(e: FormEvent) { e.preventDefault(); void run(async () => {
    const u = await updateProfile(name, avatar); setUser(u); setName(u.name); setAvatar(u.avatar ?? null);
    window.dispatchEvent(new Event('voice-ai-profile-updated')); setNotice('Đã lưu thông tin cá nhân.');
  }); }
  function password(e: FormEvent) { e.preventDefault(); if (next !== confirm) { setError('Mật khẩu xác nhận không khớp.'); return; }
    if (!window.confirm('Đổi mật khẩu sẽ đăng xuất khỏi tất cả thiết bị. Tiếp tục?')) return;
    void run(async () => { await changePassword(current, next); window.location.replace('/login'); });
  }
  if (!user) return <div className="profile-card">{error ? <><p className="auth-error">{error}</p><button className="profile-secondary" onClick={() => window.location.reload()}>Thử lại</button></> : 'Đang tải hồ sơ...'}</div>;
  return <div className="profile-page">
    <section className="dashboard-hero"><div><p className="hero-eyebrow">VOICE AI / TÀI KHOẢN</p><h1>Hồ sơ cá nhân</h1><p className="hero-description">Quản lý thông tin, mật khẩu và các phiên đăng nhập của bạn.</p></div><span className="profile-role">{user.role === 'ADMIN' ? 'Quản trị viên' : 'Người dùng'}</span></section>
    {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="profile-notice" role="status">{notice}</p>}
    <div className="profile-grid">
      <section className="profile-card"><h2><UserRound size={20}/> Thông tin cá nhân</h2><p>Cập nhật tên hiển thị và ảnh đại diện.</p>
        <form className="profile-form" onSubmit={save}>
          <div className="profile-avatar-row"><span className="profile-avatar">{avatar ? <img src={avatar} alt="Ảnh đại diện"/> : (name || user.name).slice(0,1).toUpperCase()}</span><div><label className="profile-upload"><Camera size={16}/> Chọn ảnh<input type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} disabled={busy}/></label><button className="profile-text" type="button" disabled={busy} onClick={() => setAvatar(null)}>Xóa ảnh</button><small>JPG, PNG, WebP · tối đa 5 MB</small></div></div>
          <label>Họ và tên<input value={name} required maxLength={100} onChange={e => setName(e.target.value)} autoComplete="name"/></label>
          <label>Email<input value={user.email} readOnly/></label><small>Email chưa hỗ trợ thay đổi trong phiên bản này.</small>
          <label>Ngày tham gia<input value={date(user.createdAt)} readOnly/></label>
          <button className="auth-submit" disabled={busy}>Lưu thay đổi</button>
        </form>
      </section>
      <section className="profile-card"><h2><ShieldCheck size={20}/> Bảo mật tài khoản</h2><p>Đổi mật khẩu để bảo vệ tài khoản.</p>
        {user.hasPassword ? <form className="profile-form" onSubmit={password}>
          <label>Mật khẩu hiện tại<input type="password" required maxLength={128} autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)}/></label>
          <label>Mật khẩu mới<input type="password" required minLength={10} maxLength={128} autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)}/></label>
          <label>Xác nhận mật khẩu mới<input type="password" required minLength={10} maxLength={128} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)}/></label>
          <small>Mật khẩu mới từ 10 đến 128 ký tự. Sau khi đổi, bạn cần đăng nhập lại trên mọi thiết bị.</small>
          <button className="auth-submit" disabled={busy}>Đổi mật khẩu</button>
        </form> : <p>Tài khoản dùng phương thức đăng nhập mạng xã hội, chưa có mật khẩu riêng.</p>}
      </section>
    </div>
    <section className="profile-card oauth-profile"><h2><ShieldCheck size={20}/> Phương thức đăng nhập</h2>
      <p>{user.hasPassword ? 'Xác nhận mật khẩu hiện tại để liên kết tài khoản Google hoặc Facebook.' : 'Tài khoản mạng xã hội hiện chưa hỗ trợ liên kết thêm nhà cung cấp.'}</p>
      {user.hasPassword && <label className="profile-form">Mật khẩu hiện tại<input type="password" value={linkPassword} autoComplete="current-password" maxLength={128} onChange={e => setLinkPassword(e.target.value)}/></label>}
      <div className="oauth-buttons">{(['google','facebook'] as const).map(p => <button key={p} type="button" className="oauth-button" disabled={busy || !providers[p] || connected.includes(p) || !user.hasPassword} onClick={() => linkProvider(p)}><span className={p==='google'?'oauth-google':'oauth-facebook'}>{p==='google'?'G':'f'}</span>{p==='google'?'Google':'Facebook'} · {connected.includes(p)?'Đã liên kết':providers[p]?'Liên kết':'Chưa cấu hình'}</button>)}</div>
    </section>
    <section className="profile-card"><div className="profile-section-head"><div><h2><Monitor size={20}/> Phiên đăng nhập</h2><p>Các phiên còn hiệu lực của tài khoản này.</p></div><button className="profile-danger" disabled={busy} onClick={() => { if (window.confirm('Đăng xuất khỏi tất cả thiết bị, kể cả thiết bị hiện tại?')) void run(async () => { await logoutAll(); window.location.replace('/login'); }); }}><LogOut size={16}/> Đăng xuất tất cả</button></div>
      <div className="profile-sessions">{sessions.length === 0 && <p>Không có phiên đang hoạt động.</p>}{sessions.map(s => <div className="profile-session" key={s.id}><span className="profile-session-icon"><Monitor size={20}/></span><div className="profile-session-info"><strong>{s.current ? 'Phiên hiện tại' : 'Phiên đăng nhập khác'}</strong><small>{s.userAgent || 'Thiết bị chưa được ghi nhận'}</small><small>Đăng nhập: {date(s.createdAt)} · Hết hạn: {date(s.expiresAt)}</small></div>{s.current ? <span className="profile-current">Đang sử dụng</span> : <button className="profile-secondary" disabled={busy} onClick={() => { if (window.confirm('Thu hồi phiên này?')) void run(async () => { await revokeSession(s.id); setSessions(await listSessions()); setNotice('Đã thu hồi phiên đăng nhập.'); }); }}>Thu hồi</button>}</div>)}</div>
    </section>
  </div>;
}
