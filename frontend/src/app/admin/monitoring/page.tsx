"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, CheckCircle2, Clock, RefreshCw, AlertCircle } from "lucide-react";
import { http, flowLabel, fmtDate, FLOWS } from "@/lib/api";

type Metric = { flow:string; total:number; done:number; failed:number; pending:number; history:number; measured:number; avgSeconds:number|null; latestDone:number; latestFailed:number; latestPending:number };
type Run = { key:string; callId:number; flow:string; status:string; startedAt:string|null; finishedAt:string|null; runNumber:number|null; latest:boolean; legacy:boolean; seconds:number|null; errorLabel:string|null };
type Runs = { metrics:Metric[]; rows:Run[]; total:number; page:number; pageSize:number; checkedAt:string };
type Health = { backend:boolean; database:boolean; n8n:{ok:boolean;status:number|null;ms:number}; checkedAt:string };
const label = (s:string) => ({ DONE:"Hoàn tất", FAILED:"Thất bại", PROCESSING:"Đang xử lý", PENDING:"Đang chờ" } as Record<string,string>)[s] ?? s;
const duration = (n:number|null) => n===null ? "—" : n < 60 ? `${n.toFixed(1)} giây` : `${(n/60).toFixed(1)} phút`;
const date = (s:string|null) => s ? fmtDate(s) : "—";
const initial = { flow:"", status:"", callId:"", scope:"all" };
export default function Monitoring() {
  const [draft,setDraft]=useState(initial), [filters,setFilters]=useState(initial), [page,setPage]=useState(1);
  const [data,setData]=useState<Runs|null>(null), [health,setHealth]=useState<Health|null>(null);
  const [error,setError]=useState(""), [healthError,setHealthError]=useState(""), [auto,setAuto]=useState(true), [revision,setRevision]=useState(0);
  useEffect(()=>{
    let alive=true, busy=false;
    const load=async()=>{ if(busy || !alive)return; busy=true;
      try {
        const q=new URLSearchParams({...filters,page:String(page)});
        const next=await http<Runs>(`/admin/monitoring/runs?${q}`);
        if(alive){setData(next);setError("");}
      } catch(e){if(alive){setData(null);setError((e as Error).message === "HTTP 403" ? "Bạn không có quyền quản trị." : "Không tải được dữ liệu giám sát.");}}
      finally{busy=false;}
    };
    void load(); const timer=auto ? setInterval(()=>{if(document.visibilityState === "visible")void load();},10000) : undefined;
    const visible=()=>{if(auto && document.visibilityState === "visible")void load();}; document.addEventListener("visibilitychange",visible);
    return ()=>{alive=false; if(timer)clearInterval(timer);document.removeEventListener("visibilitychange",visible);};
  },[filters,page,auto,revision]);
  useEffect(()=>{
    let alive=true,busy=false;
    const load=async()=>{if(busy || !alive)return;busy=true;try{const next=await http<Health>("/admin/monitoring/health");if(alive){setHealth(next);setHealthError("");}}catch{if(alive){setHealth(null);setHealthError("Không kiểm tra được kết nối.");}}finally{busy=false;}};
    void load();const timer=auto ? setInterval(()=>{if(document.visibilityState === "visible")void load();},15000):undefined;
    const visible=()=>{if(auto && document.visibilityState === "visible")void load();}; document.addEventListener("visibilitychange",visible);
    return ()=>{alive=false;if(timer)clearInterval(timer);document.removeEventListener("visibilitychange",visible);};
  },[auto,revision]);
  const total=data?.metrics.reduce((n,m)=>n+m.total,0)??0;
  const failed=data?.metrics.reduce((n,m)=>n+m.failed,0)??0;
  const done=data?.metrics.reduce((n,m)=>n+m.done,0)??0;
  const pending=data?.metrics.reduce((n,m)=>n+m.pending,0)??0;
  return <section className="admin-v5"><div className="dashboard-hero"><div><p className="hero-eyebrow">VOICE AI / WORKFLOW MONITORING</p><h1>Giám sát AI & n8n</h1><p className="hero-description">Theo dõi lần chạy, trạng thái mới nhất và kết nối hệ thống.</p></div><button className="hero-button secondary" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={16}/> Làm mới</button></div>
  <article className="av-card"><div className="av-line"><h2>Kết nối hệ thống</h2><label><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/> Tự động cập nhật</label></div>{healthError&&<p className="auth-error">{healthError}</p>}{health ? <><div className="av-line"><span>Backend</span><span className="av-pill good">Đã phản hồi</span></div><div className="av-line"><span>PostgreSQL</span><span className={`av-pill ${health.database?"good":"bad"}`}>{health.database?"Đã phản hồi":"Không phản hồi"}</span></div><div className="av-line"><span>n8n · Health endpoint</span><span className={`av-pill ${health.n8n.ok?"good":"bad"}`}>{health.n8n.ok?`Đã phản hồi · ${health.n8n.ms} ms`:`Không xác nhận được · ${health.n8n.status??"timeout / kết nối"}`}</span></div><small>Kiểm tra lúc {date(health.checkedAt)}. Health check không xác nhận từng workflow hoặc Gemini hoạt động.</small></>:<p>Chưa có kết quả kiểm tra.</p>}</article>
  {error&&<p className="auth-error" role="alert">{error}</p>}
  {data&&<><div className="av-metrics">{[{title:"Lần chạy ghi nhận",value:total,Icon:Activity},{title:"Hoàn tất",value:done,Icon:CheckCircle2},{title:"Thất bại (lịch sử)",value:failed,Icon:AlertCircle},{title:"Đang chờ / xử lý",value:pending,Icon:Clock}].map(({title,value,Icon})=><article className="av-card" key={title}><span className="av-icon"><Icon size={20}/></span><p>{title}</p><strong className="av-value">{value}</strong></article>)}</div>
  <article className="av-card"><h2>Hiệu suất bốn luồng AI</h2><p>Thống kê toàn hệ thống, gồm lịch sử ghi nhận được. Tỷ lệ tính trên các lần đã kết thúc; thời gian trung bình chỉ tính bản ghi có đủ mốc thời gian.</p><div className="av-scroll"><table><thead><tr><th>Luồng</th><th>Lần chạy</th><th>Tỷ lệ thành công</th><th>Mới nhất: xong / lỗi / chờ</th><th>Thời gian TB (mẫu)</th></tr></thead><tbody>{FLOWS.map(f=>{const m=data.metrics.find(x=>x.flow===f.key);const rate=m&&m.done+m.failed?Math.round(m.done/(m.done+m.failed)*100):null;return <tr key={f.key}><td>{f.label}</td><td>{m?.total??0}</td><td>{rate===null?"—":<><strong>{rate}%</strong><div className="av-track" style={{minWidth:80,marginTop:6}}><span style={{width:`${rate}%`}}/></div></>}</td><td>{m?.latestDone??0} / {m?.latestFailed??0} / {m?.latestPending??0}</td><td>{duration(m?.avgSeconds??null)} ({m?.measured??0})</td></tr>})}</tbody></table></div></article></>}
  <article className="av-card"><h2>Lịch sử xử lý</h2><p>Summary cũ chỉ có trạng thái còn lưu, không thể khôi phục các lần đã bị ghi đè. Dấu — nghĩa là chưa có dữ liệu.</p><form className="av-filters" style={{marginTop:16}} onSubmit={e=>{e.preventDefault();setData(null);setPage(1);setFilters({...draft});}}><label>Mã cuộc gọi<input value={draft.callId} inputMode="numeric" pattern="[0-9]{0,10}" onChange={e=>setDraft({...draft,callId:e.target.value})} placeholder="Ví dụ: 8"/></label><label>Luồng<select value={draft.flow} onChange={e=>setDraft({...draft,flow:e.target.value})}><option value="">Tất cả</option>{FLOWS.map(f=><option key={f.key} value={f.key}>{f.label}</option>)}</select></label><label>Trạng thái<select value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value})}><option value="">Tất cả</option>{["DONE","FAILED","PROCESSING","PENDING"].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label><label>Phạm vi<select value={draft.scope} onChange={e=>setDraft({...draft,scope:e.target.value})}><option value="all">Mọi lần ghi nhận</option><option value="latest">Chỉ lần mới nhất</option></select></label><button className="av-button primary" type="submit">Áp dụng</button><button className="av-button" type="button" onClick={()=>{setDraft(initial);setFilters({...initial});setPage(1);}}>Đặt lại</button></form>
  {data ? <><div className="av-scroll"><table><thead><tr><th>Cuộc gọi</th><th>Luồng</th><th>Lần</th><th>Trạng thái</th><th>Bắt đầu</th><th>Kết thúc</th><th>Thời gian</th><th>Ghi chú</th></tr></thead><tbody>{data.rows.map(r=><tr key={r.key}><td><Link href={`/calls/${r.callId}`} className="av-button">#{r.callId}</Link></td><td>{flowLabel(r.flow)}</td><td>{r.runNumber??"—"}<small>{r.latest?"Mới nhất":"Lịch sử"}</small></td><td><span className={`av-pill ${r.status==="DONE"?"good":r.status==="FAILED"?"bad":""}`}>{label(r.status)}</span></td><td>{date(r.startedAt)}</td><td>{date(r.finishedAt)}</td><td>{duration(r.seconds)}</td><td>{r.errorLabel??(r.legacy?"Dữ liệu cũ":"—")}</td></tr>)}</tbody></table>{!data.rows.length&&<p>Không có bản ghi phù hợp.</p>}</div><div className="av-pagination"><span>{data.total} bản ghi</span><button className="av-button" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Trước</button><span>Trang {page} / {Math.max(1,Math.ceil(data.total/data.pageSize))}</span><button className="av-button" disabled={page*data.pageSize>=data.total} onClick={()=>setPage(p=>p+1)}>Sau</button></div><small>Cập nhật: {date(data.checkedAt)} · {auto?"Mỗi 10 giây":"Thủ công"}</small></>:<p>{error?"Chưa có dữ liệu.":"Đang tải..."}</p>}</article></section>;
}
