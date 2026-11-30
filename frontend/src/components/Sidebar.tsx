"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Mic, PhoneCall, Target, Ticket, Users, UserRound, ShieldCheck, ClipboardList, Activity } from "lucide-react";

const NAV = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/calls", label: "Cuộc gọi", icon: PhoneCall },
  { href: "/tickets", label: "Khiếu nại", icon: Ticket },
  { href: "/leads", label: "Khách tiềm năng", icon: Target },
  { href: "/profile", label: "Hồ sơ cá nhân", icon: UserRound },
];

export default function Sidebar({ collapsed, mobile, onNavigate, isAdmin }: { isAdmin: boolean; collapsed: boolean; mobile: boolean; onNavigate: () => void }) {
  const pathname = usePathname();
  return (
    <aside className={`app-sidebar ${collapsed ? "is-collapsed" : ""} ${mobile ? "is-mobile-open" : ""}`}>
      <Link href="/" className="brand" onClick={onNavigate} aria-label="Voice AI - Trang chủ">
        <span className="brand-mark"><Mic size={23} /></span>
        <span className="sidebar-copy"><strong>Voice<span className="brand-accent"> AI</span></strong><small>CALL INTELLIGENCE</small></span>
      </Link>
      <nav className="sidebar-nav" aria-label="Điều hướng chính">
        <p className="nav-caption sidebar-copy">KHÔNG GIAN LÀM VIỆC</p>
        {(isAdmin ? [...NAV, {href: "/admin", label: "Quản trị hệ thống", icon: ShieldCheck}, {href: "/admin/monitoring", label: "Giám sát AI", icon: Activity}, {href: "/admin/audit", label: "Nhật ký quản trị", icon: ClipboardList}, {href: "/admin/users", label: "Quản lý tài khoản", icon: Users}] : NAV).map(({ href, label, icon: Icon }) => {
          const active = (href === "/" || href === "/admin") ? pathname === href : pathname === href || pathname.startsWith(href + "/");
          return <Link key={href} href={href} onClick={onNavigate} title={label} aria-label={label} aria-current={active ? "page" : undefined} className={`nav-item ${active ? "is-active" : ""}`}><Icon size={19} /><span className="sidebar-copy">{label}</span></Link>;
        })}
      </nav>
      <div className="sidebar-footer sidebar-copy"><span className="footer-dot" /> AI CALL WORKSPACE <small>Voice AI · CD2</small></div>
    </aside>
  );
}
