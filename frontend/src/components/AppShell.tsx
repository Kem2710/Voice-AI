"use client";

import { useEffect, useState } from "react";
import { Menu, Moon, Sun, PanelLeftClose, PanelLeftOpen, LogOut, UserRound, ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AuthError, getMe, logout, type User } from "@/lib/auth";
import { SessionContext } from "@/lib/session-context";
import Sidebar from "@/components/Sidebar";
import "./account-v3.css";
import "./admin-v5.css";
import { LoadingSkeleton, StatusPanel } from "@/components/UiState";

const titles: Record<string, string> = { "/": "Tổng quan", "/calls": "Cuộc gọi", "/tickets": "Khiếu nại", "/leads": "Khách tiềm năng", "/admin": "Quản trị hệ thống", "/admin/monitoring": "Giám sát AI", "/admin/audit": "Nhật ký quản trị", "/admin/users": "Quản lý tài khoản", "/profile": "Hồ sơ cá nhân" };

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [dark, setDark] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const pathname = usePathname();
  const publicPage = pathname === "/login" || pathname === "/register";
  const [user, setUser] = useState<User | null>(null);
  const [authState, setAuthState] = useState<"loading" | "ready" | "error">("loading");
  const [authError, setAuthError] = useState("");
  useEffect(() => {
    if (publicPage) return;
    let active = true;
    const refresh = () => getMe().then(u => { if (active) { setUser(u); setAuthState("ready"); } }).catch(e => {
      if (!active) return;
      if (e instanceof AuthError && e.status === 401) window.location.replace("/login");
      else { setAuthState("error"); setAuthError("Không kiểm tra được phiên đăng nhập. Hãy kiểm tra backend."); }
    });
    void refresh();
    window.addEventListener("voice-ai-profile-updated", refresh);
    return () => { active = false; window.removeEventListener("voice-ai-profile-updated", refresh); };
  }, [publicPage, pathname]);
  useEffect(() => { setAccountOpen(false); setMobile(false); }, [pathname]);
  useEffect(() => {
    if (!mobile) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setMobile(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [mobile]);
  async function signOut() {
    try { await logout(); window.location.replace("/login"); }
    catch { setAuthError("Không thể đăng xuất. Hãy kiểm tra kết nối rồi thử lại."); }
  }
  useEffect(() => {
    const saved = localStorage.getItem("voice-ai-theme");
    const next = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme = next ? "dark" : "light";
    setDark(next);
  }, []);
  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    localStorage.setItem("voice-ai-theme", next ? "dark" : "light");
  }
  const title = titles[pathname] ?? (pathname.startsWith("/calls/") ? "Chi tiết cuộc gọi" : "Không gian làm việc");
  if (publicPage) return <>{children}</>;
  if (authState === "loading" || (!user && authState !== "error")) return <main className="v7-auth-loading"><LoadingSkeleton label="Đang kiểm tra phiên đăng nhập…" /></main>;
  if (!user || authState !== "ready") return <main className="auth-status"><p>{authState === "error" ? authError : "Đang kiểm tra phiên đăng nhập..."}</p>{authState === "error" && <button className="auth-submit" onClick={() => window.location.reload()}>Thử lại</button>}</main>;
  return (
    <div className="app-shell">
      {mobile && <button className="mobile-overlay" aria-label="Đóng menu" onClick={() => setMobile(false)} />}
      <Sidebar isAdmin={user.role === "ADMIN"} collapsed={collapsed} mobile={mobile} onNavigate={() => setMobile(false)} />
      <div className="workspace">
        <header className="topbar">
          <div className="flex min-w-0 items-center gap-3">
            <button className="icon-button mobile-toggle" aria-label="Mở menu" onClick={() => setMobile(true)}><Menu size={20} /></button>
            <button className="icon-button desktop-toggle" aria-label={collapsed ? "Mở rộng menu" : "Thu gọn menu"} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}</button>
            <span className="breadcrumb">Không gian làm việc <span>/</span> <strong>{title}</strong></span>
          </div>
          <div className="account-actions"><div className="account-menu-wrap"><button type="button" className="account-identity profile-trigger" aria-label="Menu tài khoản" aria-expanded={accountOpen} onClick={() => setAccountOpen(v => !v)} onKeyDown={e => { if (e.key === 'Escape') setAccountOpen(false); }}><span className="account-avatar">{user.avatar ? <img src={user.avatar} alt=""/> : user.name.slice(0, 1).toUpperCase()}</span><span className="account-copy"><strong>{user.name}</strong><small>{user.role === "ADMIN" ? "Quản trị viên" : "Người dùng"}</small></span><ChevronDown size={15}/></button>
          {accountOpen && <><button className="account-menu-overlay" aria-label="Đóng menu tài khoản" onClick={() => setAccountOpen(false)}/><div className="account-menu"><div className="account-menu-email">{user.email}</div><Link href="/profile" onClick={() => setAccountOpen(false)}><UserRound size={17}/> Hồ sơ cá nhân</Link><button onClick={signOut}><LogOut size={17}/> Đăng xuất</button></div></> }</div>
          <button className="icon-button" onClick={toggleTheme} aria-label={dark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"} title={dark ? "Giao diện sáng" : "Giao diện tối"}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button></div>
        </header>
        <main className="workspace-content">{authError && <p role="alert" className="auth-error">{authError}</p>}{(pathname === "/admin" || pathname.startsWith("/admin/")) && user.role !== "ADMIN" ? <StatusPanel code={403}/> : <SessionContext.Provider value={user}>{children}</SessionContext.Provider>}</main>
      </div>
    </div>
  );
}
