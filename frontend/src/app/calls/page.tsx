"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlowChip, StatusBadge } from "@/components/Badges";
import { LoadingSkeleton } from "@/components/UiState";
import UploadForm from "@/components/UploadForm";
import { type CallDirectory, type DirectoryCall, fmtDate, flowLabel, getCallDirectory } from "@/lib/api";
import { useVisiblePolling } from "@/lib/use-visible-polling";

function Flows({call}: {call: DirectoryCall}) {
  return <div className="flex flex-wrap gap-1">{(call.summaryAttempt || call.status !== "DONE") ? <FlowChip label="Tóm tắt" status={call.status}/> : null}{call.flows.map(f=><FlowChip key={f.flow} label={flowLabel(f.flow)} status={f.status}/>)}</div>;
}
export default function CallsPage() {
  const [draft,setDraft]=useState("");
  const [q,setQ]=useState("");
  const [status,setStatus]=useState("");
  const [page,setPage]=useState(1);
  const [data,setData]=useState<CallDirectory|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const request=useRef<AbortController|null>(null);
  const load=useCallback(async()=>{
    request.current?.abort();
    const controller=new AbortController(); request.current=controller;
    try {
      const next=await getCallDirectory(q,status,page,controller.signal);
      if(controller.signal.aborted)return;
      const last=Math.max(1,Math.ceil(next.total/next.pageSize));
      if(page>last){setPage(last);return;}
      setData(next);setError("");
    }catch{if(!controller.signal.aborted)setError("Không tải được danh sách cuộc gọi. Kiểm tra kết nối hoặc thử lại.");}
    finally{if(!controller.signal.aborted){setLoading(false);request.current=null;}}
  },[q,status,page]);
  useEffect(()=>{setLoading(true);setData(null);void load();return()=>request.current?.abort();},[load]);
  useVisiblePolling(load,3000,!!data?.active);
  function afterUpload(){setDraft("");setQ("");setStatus("");setPage(1);if(!q&&!status&&page===1)void load();}
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-semibold">Cuộc gọi</h1><p className="text-sm text-slate-500">Tải file ghi âm lên, chọn luồng AI cần chạy</p></div>
    <UploadForm onDone={afterUpload}/>
    <article className="av-card"><form className="av-filters v7b-call-filters" onSubmit={e=>{e.preventDefault();setPage(1);setQ(draft.trim());}}><label>Tìm kiếm<input value={draft} onChange={e=>setDraft(e.target.value)} maxLength={100} placeholder="Tên, số điện thoại hoặc #ID"/></label><label>Trạng thái<select value={status} onChange={e=>{setPage(1);setStatus(e.target.value);}}><option value="">Tất cả</option><option value="DONE">Hoàn tất</option><option value="PROCESSING">Đang xử lý</option><option value="FAILED">Lỗi</option></select></label><button className="av-button primary" type="submit">Tìm kiếm</button><button type="button" className="av-button" onClick={()=>{setDraft("");setQ("");setStatus("");setPage(1);if(!q&&!status&&page===1)void load();}}>Đặt lại</button></form></article>
    {error&&<p className="auth-error" role="alert">{error} <button className="av-button" onClick={()=>void load()}>Thử lại</button></p>}
    {loading&&!data?<LoadingSkeleton label="Đang tải danh sách cuộc gọi…"/>:data&&<article className="av-card"><div className="av-line"><h2>Danh sách cuộc gọi ({data.total})</h2><button className="av-button" onClick={()=>void load()}>Làm mới</button></div>
    <div className="av-scroll v7b-users-desktop"><table><thead><tr><th>#</th><th>Khách hàng</th><th>Thời gian</th><th>Các luồng</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{data.rows.map(c=><tr key={c.id}><td>{c.id}</td><td><strong>{c.customerName??"—"}</strong><small>{c.phone??""}</small></td><td>{fmtDate(c.createdAt)}</td><td><Flows call={c}/></td><td><StatusBadge status={c.overallStatus}/></td><td><Link href={`/calls/${c.id}`} className="av-button">Chi tiết</Link></td></tr>)}</tbody></table></div>
    <div className="v7b-users-mobile">{data.rows.map(c=><article key={c.id} className="v7b-user-card"><div className="av-line"><strong>#{c.id} · {c.customerName??"—"}</strong><StatusBadge status={c.overallStatus}/></div><small>{c.phone??""} {fmtDate(c.createdAt)}</small><Flows call={c}/><Link href={`/calls/${c.id}`} className="av-button">Chi tiết</Link></article>)}</div>
    {!data.rows.length&&<p className="p-4 text-center">Không có cuộc gọi phù hợp.</p>}
    <div className="av-pagination"><button className="av-button" disabled={loading||page<=1} onClick={()=>setPage(p=>p-1)}>Trước</button><span>Trang {page} / {Math.max(1,Math.ceil(data.total/data.pageSize))}</span><button className="av-button" disabled={loading||page*data.pageSize>=data.total} onClick={()=>setPage(p=>p+1)}>Sau</button></div></article>}
  </div>;
}
