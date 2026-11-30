"use client";

import { useEffect, useRef, useState } from "react";
import { UploadCloud, CheckCircle2, FileAudio, X } from "lucide-react";
import { FLOWS, uploadCall } from "@/lib/api";

const MAX_BYTES = 14 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {mp3:"audio/mpeg", wav:"audio/wav", m4a:"audio/mp4", mp4:"audio/mp4", flac:"audio/flac", ogg:"audio/ogg", opus:"audio/ogg", aac:"audio/aac", aiff:"audio/aiff", aif:"audio/aiff"};
const MIME_ALIASES: Record<string, string> = {"audio/mp3":"audio/mpeg", "audio/x-wav":"audio/wav", "audio/wave":"audio/wav", "audio/x-m4a":"audio/mp4", "audio/m4a":"audio/mp4", "audio/x-flac":"audio/flac"};
function validate(file: File | undefined) {
  if (!file || !file.size) return "Vui lòng chọn file audio không rỗng.";
  if (file.size > MAX_BYTES) return "File vượt quá giới hạn 14 MiB (14.680.064 byte).";
  const mime = file.type.toLowerCase().split(";")[0].trim();
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const type = MIME_ALIASES[mime] || ((!mime || mime === "application/octet-stream") ? EXTENSIONS[ext] : mime);
  if (!Object.values(EXTENSIONS).includes(type)) return "Định dạng chưa được V6C hỗ trợ. Hãy chọn MP3, WAV, M4A, FLAC, OGG, AAC hoặc AIFF.";
  return "";
}
export default function UploadForm({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [file, setFile] = useState<File>();
  const [notice, setNotice] = useState("");
  const [drag, setDrag] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(""), 5000); return () => clearTimeout(t); }, [notice]);
  function choose(next: File | undefined) {
    const issue = validate(next); setError(issue); setNotice(""); setFile(issue ? undefined : next);
    if (fileInput.current) fileInput.current.value = "";
  }
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (submitting.current) return;
    const form = e.currentTarget; const data = new FormData(form);
    const issue = validate(file);
    if (issue || !file) { setError(issue); return; }
    if (!data.getAll("flows").length) { setError("Chọn ít nhất một luồng phân tích."); return; }
    data.set("file", file); submitting.current = true; setBusy(true); setError(""); setNotice("");
    try { await uploadCall(data); form.reset(); setFile(undefined); setNotice("Đã tải lên cuộc gọi. Hệ thống sẽ cập nhật kết quả phân tích."); onDone(); }
    catch (err) { setError(err instanceof Error ? err.message : "Không thể tải lên cuộc gọi."); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <form onSubmit={onSubmit} className="v7-upload">
    <div className="v7-upload-head"><span className="v7-upload-icon"><UploadCloud size={24}/></span><div><h2>Tải lên cuộc gọi mới</h2><p>Chọn bản ghi âm và các luồng AI cần phân tích.</p></div></div>
    <fieldset disabled={busy} className="v7-upload-fields">
      <div className="v7-upload-grid"><label> Tên khách hàng<input name="customerName" placeholder="Nhập tên khách hàng" /></label><label>Số điện thoại<input name="phone" type="tel" placeholder="Nhập số điện thoại" /></label></div>
      <label className={`v7-dropzone ${drag ? "is-drag" : ""}`} onDragOver={e => { e.preventDefault(); if (!busy) setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); if (!busy) choose(e.dataTransfer.files[0]); }}>
        <input ref={fileInput} name="file" type="file" accept=".mp3,.wav,.m4a,.mp4,.aac,.ogg,.opus,.flac,.aiff,.aif" className="sr-only" onChange={e => choose(e.target.files?.[0])}/>
        {file ? <FileAudio size={26}/> : <UploadCloud size={26}/>}
        <strong>{file ? file.name : "Nhấn để chọn hoặc kéo thả file ghi âm"}</strong><small>{file ? `${(file.size / (1024 * 1024)).toFixed(2)} MiB · Nhấn để thay file` : "MP3, WAV, M4A… · Tối đa 14 MiB"}</small>
      </label>
      {file && <button type="button" className="av-button" onClick={() => { setFile(undefined); setError(""); }}><X size={15}/> Bỏ file đã chọn</button>}
      <fieldset className="v7-flow-fieldset"><legend>Luồng phân tích</legend><div className="v7-flow-grid">{FLOWS.map(f => <label key={f.key} className="v7-flow-option"><input type="checkbox" name="flows" value={f.key} defaultChecked/><span><strong>{f.label}</strong><small>{f.desc}</small></span></label>)}</div></fieldset>
      <div className="v7-upload-actions"><button className="auth-submit" disabled={busy}>{busy ? "Đang tải lên…" : "Tải lên và phân tích"}</button><small>Chỉ tải bản ghi mà bạn có quyền sử dụng.</small></div>
    </fieldset>
    {error && <p className="auth-error" role="alert">{error}</p>}
    {notice && <div className="v7-toast" role="status"><CheckCircle2 size={21}/><span>{notice}</span><button type="button" aria-label="Đóng thông báo" onClick={() => setNotice("")}><X size={18}/></button></div>}
  </form>;
}
