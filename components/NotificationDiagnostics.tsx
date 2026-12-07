import React,{useEffect,useRef,useState} from 'react';
import {Activity,X} from 'lucide-react';
import {notifyDiag} from '../notificationDiagnostics';

function Details(){
  const [enabled,setEnabled]=useState(false);
  useEffect(()=>{if(enabled)return notifyDiag.start()},[enabled]);
  const [snapshot,setSnapshot]=useState(()=>notifyDiag.snapshot());
  const [clearAsk,setClearAsk]=useState(false);
  useEffect(()=>{const timer=setInterval(()=>setSnapshot(notifyDiag.snapshot()),1000);return()=>clearInterval(timer)},[]);
  const received=[...snapshot.events].reverse().find(e=>e.kind==='received'&&e.outcome==='accepted');
  const audio=[...snapshot.events].reverse().find(e=>e.kind==='audio_scheduled'&&e.eventId===received?.eventId);
  const exportFile=()=>{if(!window.confirm('下載通知診斷紀錄（JSON）到下載資料夾？'))return;const blob=new Blob([JSON.stringify(notifyDiag.exportData(),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`raja-notification-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
  return <>
    <label className="flex items-center gap-2 mb-3 font-bold"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>啟用通知診斷</label>
    <p className="text-xs mb-3">僅管理員使用，關閉面板即停止；不會自動下載。</p>
    <div className="rounded-2xl bg-[#8FA6AC]/10 p-3 space-y-3 text-sm">
      <p>{snapshot.connection==='SUBSCRIBED'?'🟢 已連線':snapshot.connection==='starting'?'🟡 連線中':'🔴 已斷線'}</p>
      <p>📍 {received?`${received.channel} 頻道 · ${new Date(received.at).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',hour12:false})}`:'尚無紀錄'}</p>
      <p>⏱ 接收→播放呼叫：{typeof audio?.receiveToScheduleMs==='number'?`${(audio.receiveToScheduleMs/1000).toFixed(2)} 秒`:'尚無紀錄'}</p>
    </div>
    {!snapshot.storageOK&&<p role="status" className="text-sm text-amber-700 mt-2">⚠️ 無法儲存，請先匯出。</p>}
    <div className="flex flex-wrap gap-2 my-3">
      <button onClick={exportFile} className="flex-1 whitespace-nowrap rounded-xl px-3 py-2 bg-[#8FA6AC] text-white font-bold">📥 匯出紀錄</button>
      <button onClick={()=>setClearAsk(!clearAsk)} className="flex-1 whitespace-nowrap rounded-xl px-3 py-2 border border-[#8FA6AC]/40">🗑 清除紀錄</button>
    </div>
    {clearAsk&&<div className="rounded-xl bg-amber-50 text-gray-800 p-3 text-sm"><p>清除本機紀錄？</p><button className="underline p-2" onClick={()=>{notifyDiag.clear();setSnapshot(notifyDiag.snapshot());setClearAsk(false)}}>確認清除</button><button className="underline p-2" onClick={()=>setClearAsk(false)}>取消</button></div>}
    <p className="text-xs text-gray-400 text-center">僅存本機</p>
  </>;
}
export default function NotificationDiagnostics(){
  const [open,setOpen]=useState(false);
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!open)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);ref.current?.querySelector('button')?.focus()}};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)},[open]);
  return <div ref={ref} className="relative">
    <button title="通知延遲診斷" aria-label="通知延遲診斷" aria-expanded={open} aria-controls="notify-diagnostics-panel" onClick={()=>setOpen(!open)} className={`p-2 md:p-3 rounded-2xl shadow-md border-2 transition-colors ${open?'bg-[#8FA6AC] text-white border-[#8FA6AC]':'bg-white dark:bg-zinc-800 text-[#8FA6AC] border-gray-100 dark:border-zinc-700'}`}><Activity className="w-4 h-4 md:w-5 md:h-5"/></button>
    {open&&<section id="notify-diagnostics-panel" aria-label="通知延遲診斷面板" className="fixed sm:absolute right-3 sm:right-0 top-20 sm:top-full mt-3 w-[calc(100vw-24px)] sm:w-[340px] max-h-[75vh] overflow-y-auto z-[90] bg-white dark:bg-zinc-900 text-gray-700 dark:text-gray-200 border-2 border-[#8FA6AC]/30 rounded-3xl shadow-2xl p-5">
      <div className="flex items-center justify-between mb-3"><h2 className="font-black text-lg text-[#8FA6AC]">🔔 通知診斷</h2><button aria-label="收合通知診斷" onClick={()=>setOpen(false)} className="p-2 rounded-xl hover:bg-[#8FA6AC]/10"><X size={18}/></button></div><Details/>
    </section>}
  </div>;
}
