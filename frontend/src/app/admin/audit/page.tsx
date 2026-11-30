"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {http} from "@/lib/api";
type State={role:string;locked:boolean};
type Row={id:string;createdAt:string;actorName:string;targetName:string;targetEmail:string|null;before:State;after:State};
export default function AuditPage(){const [page,setPage]=useState(1),[data,setData]=useState<{rows:Row[];total:number;pageSize:number}|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true);
useEffect(()=>{let live=true;setBusy(true);setError("");setData(null);(async()=>{const d=await http<{rows:Row[];total:number;pageSize:number}>(`/admin/audit?page=${page}`);if(live)setData(d);})().catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setBusy(false);});return()=>{live=false;};},[page]);
const state=(s:State)=>`${s.role} · ${s.locked?"Đã khóa":"Hoạt động"}`;
return <section className="admin-v5"><div className="dashboard-hero"><div><p className="hero-eyebrow">VOICE AI / AUDIT LOG</p><h1>Nhật ký quản trị</h1><p className="hero-description">Lưu thao tác đổi quyền và khóa/mở khóa từ phiên bản V5.</p></div><Link className="hero-button secondary" href="/admin">Tổng quan quản trị</Link></div>{error&&<p className="auth-error">{error}</p>}{busy&&<p>Đang tải...</p>}{data&&<article className="av-card"><h2>Lịch sử thay đổi ({data.total})</h2><div className="av-scroll"><table><thead><tr><th>Thời gian</th><th>Quản trị viên</th><th>Tài khoản đích</th><th>Trước</th><th>Sau</th></tr></thead><tbody>{data.rows.map(r=><tr key={r.id}><td>{new Date(r.createdAt).toLocaleString("vi-VN")}</td><td>{r.actorName}</td><td>{r.targetName}<small>{r.targetEmail}</small></td><td>{state(r.before)}</td><td>{state(r.after)}</td></tr>)}</tbody></table></div>{!data.rows.length&&<p>Chưa có thao tác quản trị được ghi nhận.</p>}<div className="av-pagination"><button className="av-button" disabled={busy||page<=1} onClick={()=>setPage(p=>p-1)}>Trước</button><span>Trang {page} / {Math.max(1,Math.ceil(data.total/data.pageSize))}</span><button className="av-button" disabled={busy||page*data.pageSize>=data.total} onClick={()=>setPage(p=>p+1)}>Sau</button></div></article>}</section>;
}
