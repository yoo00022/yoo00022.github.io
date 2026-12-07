// Local-only bounded diagnostics. No network, identity, console interception or raw payloads.
export const DIAG_VERSION = 'raja-notify-2026-09-21.1';
export const PREFIX = 'raja-notify-diag-v1:';
export const MAX_EVENTS = 600, MAX_SESSIONS = 6, MAX_AGE = 86400000;
const kinds = new Set(['session','visibility','online','pagehide','pageshow','gap','subscription','realtime_system','poll_start','poll_end','poll_failed','received','decision','audio_request','audio_resume','audio_scheduled','audio_failed','audio_blocked','audio_ended','audio_state','collector_stop']);
const enums: Record<string, Set<string>> = {
  source: new Set(['realtime','poll']), status: new Set(['success','dead']),
  connection: new Set(['starting','stopped','SUBSCRIBED','CHANNEL_ERROR','TIMED_OUT','CLOSED','unknown']),
  outcome: new Set(['accepted','ignored','ok','error','unknown']),
  audioState: new Set(['running','suspended','closed','interrupted','unavailable']),
  reason: new Set(['invalid_row','future_timestamp','stale_or_duplicate','inactive_window_or_killed','already_seen','muted','not_unlocked','buffer_missing','cancelled_or_expired','already_played_other_tab','context_missing','resume_rejected','context_not_running','play_returned_false','lock_failed','start_failed','resume_requested']),
};
const numbers = new Set(['channel','sourceAt','durationMs','receiveToCallMs','receiveToScheduleMs','requestToScheduleMs','wallGapMs','monoGapMs','httpStatus','requestId','attempt','bufferSeconds']);
export type DiagEvent = {kind:string; at:number; mono:number; session:string; visibility:string; online:boolean; [key:string]:unknown};
export function cleanData(input:Record<string,unknown> = {}) {
  const out:Record<string,unknown> = {};
  for(const [k,v] of Object.entries(input)) {
    if(numbers.has(k) && typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    if(enums[k] && typeof v === 'string' && enums[k].has(v)) out[k] = v;
  }
  if(typeof out.channel === 'number' && typeof out.sourceAt === 'number') out.eventId = `${out.channel}:${out.sourceAt}`;
  return out;
}
export function bounded(events:DiagEvent[], now:number) {
  return events.filter(e=>e && kinds.has(e.kind) && Number.isFinite(e.at) && e.at>=now-MAX_AGE && e.at<=now+60000).slice(-MAX_EVENTS).map(e=>({kind:e.kind,at:e.at,mono:Number.isFinite(e.mono)?e.mono:0,session:/^[a-zA-Z0-9-]{1,80}$/.test(e.session)?e.session:'unknown',visibility:e.visibility==='hidden'?'hidden':'visible',online:e.online===true,...cleanData(e)}));
}
export function createDiagnostics(env:any) {
  const session = env.id();
  let events:DiagEvent[] = [], dirty=false, flushTimer:any, gapTimer:any, refs=0, lastWall=env.now(),lastMono=env.mono(), request=0;
  let storageOK=true, connection='starting', attempt=0;
  const received = new Map<string,{mono:number;source:string;channel:number;sourceAt:number}>();
  const decisions = new Map<string,string>();
  const listeners = new Set<()=>void>();
  const emit = ()=>listeners.forEach(fn=>{try{fn()}catch{}});
  const archives = () => {
    const entries:any[]=[];
    try {
      for(let i=0;i<env.storage.length;i++) {
        const key=env.storage.key(i); if(!key?.startsWith(PREFIX))continue;
        try{ const p=JSON.parse(env.storage.getItem(key)||'null');
          if(!p || p.schemaVersion!==1 || !Array.isArray(p.events))continue;
          entries.push({key,events:bounded(p.events,env.now()),savedAt:Number(p.savedAt)||0});
        }catch{}
      }
    }catch{storageOK=false;}
    return entries.sort((a,b)=>b.savedAt-a.savedAt);
  };
  const flush = () => {
    if(flushTimer)env.clearTimeout(flushTimer); flushTimer=undefined;
    if(!dirty)return;
    try {
      events=bounded(events,env.now());
      env.storage.setItem(PREFIX+session,JSON.stringify({schemaVersion:1,appVersion:DIAG_VERSION,savedAt:env.now(),events}));
      const list=archives();
      list.forEach((p,i)=>{if(i>=MAX_SESSIONS || !p.events.length)env.storage.removeItem(p.key)});
      dirty=false; storageOK=true;
    }catch{storageOK=false;} // Memory recording continues if storage is disabled/full.
  };
  const record = (kind:string,data:Record<string,unknown>={}) => {
    try {
      if(refs===0 || !kinds.has(kind))return;
      events.push({kind,at:env.now(),mono:env.mono(),session,visibility:env.visibility(),online:env.online(),...cleanData(data)});
      if(events.length>MAX_EVENTS)events.splice(0,events.length-MAX_EVENTS);
      dirty=true;
      if(!flushTimer)flushTimer=env.timeout(flush,5000);
      emit();
    }catch{} // Diagnostics must never affect notification behaviour.
  };
  const signalData = (signal:any) => signal?{channel:signal.channelId,sourceAt:signal.at,status:signal.status}:{};
  const gap = () => {
    const wall=env.now(),mono=env.mono(),wallGapMs=wall-lastWall,monoGapMs=mono-lastMono;
    lastWall=wall;lastMono=mono;
    if(wallGapMs>45000 || monoGapMs>45000 || Math.abs(wallGapMs-monoGapMs)>5000)record('gap',{wallGapMs,monoGapMs});
  };
  const onVisibility=()=>{gap();record('visibility');if(env.visibility()==='hidden')flush()};
  const onOnline=()=>record('online');
  const onHide=()=>{record('pagehide');flush()};
  const onShow=()=>{gap();record('pageshow')};
  return {
    record,flush,signalData,
    start(){
      if(refs++===0){record('session');gapTimer=env.interval(gap,15000);env.on('visibilitychange',onVisibility);env.on('online',onOnline);env.on('offline',onOnline);env.on('pagehide',onHide);env.on('pageshow',onShow);}
      let stopped=false;
      return ()=>{if(stopped)return;stopped=true;if(refs===1)record('collector_stop');if(--refs===0){env.clearInterval(gapTimer);env.off('visibilitychange',onVisibility);env.off('online',onOnline);env.off('offline',onOnline);env.off('pagehide',onHide);env.off('pageshow',onShow);flush();received.clear();decisions.clear()}};
    },
    subscription(status:string){connection=enums.connection.has(status)?status:'unknown';if(status==='starting')attempt++;record('subscription',{connection,attempt})},
    pollStart(){const id=++request;record('poll_start',{requestId:id});return{id,mono:env.mono()}},
    pollEnd(p:any,ok:boolean,httpStatus?:number){record(ok?'poll_end':'poll_failed',{requestId:p.id,durationMs:env.mono()-p.mono,httpStatus})},
    receive(signal:any,source:string,outcome:string,reason?:string){
      if(refs===0)return;
      if(signal && outcome==='accepted' && !received.has(signal.key)){received.set(signal.key,{mono:env.mono(),source,channel:signal.channelId,sourceAt:signal.at});if(received.size>100)received.delete(received.keys().next().value!)}
      record('received',{...signalData(signal),source,outcome,reason});
    },
    decision(signal:any,reason:string){if(!signal || decisions.get(signal.key)===reason)return;decisions.set(signal.key,reason);if(decisions.size>100)decisions.delete(decisions.keys().next().value!);record('decision',{...signalData(signal),reason})},
    audioRequest(signal:any){const r=received.get(signal.key);record('audio_request',{...signalData(signal),receiveToCallMs:r?env.mono()-r.mono:undefined});return{...signalData(signal),key:signal.key,mono:env.mono()}},
    audio(kind:string,trace:any,data:Record<string,unknown>={}){if(!trace)return;const r=received.get(trace.key);record(kind,{...trace,...data,receiveToScheduleMs:kind==='audio_scheduled'&&r?env.mono()-r.mono:undefined,requestToScheduleMs:kind==='audio_scheduled'?env.mono()-trace.mono:undefined})},
    observeAudio(ctx:any){if(!ctx)return()=>{};const changed=()=>record('audio_state',{audioState:ctx.state});changed();ctx.addEventListener('statechange',changed);return()=>ctx.removeEventListener('statechange',changed)},
    subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}},
    snapshot(){events=bounded(events,env.now());return{events:[...events],storageOK,connection,session}},
    exportData(){flush();const all=archives().slice(0,MAX_SESSIONS).flatMap(p=>p.events).filter(e=>e.session!==session).concat(bounded(events,env.now())).sort((a,b)=>a.at-b.at);return{schemaVersion:1,appVersion:DIAG_VERSION,exportedAt:new Date(env.now()).toISOString(),timezone:env.timezone(),session,environment:env.environment(),limits:{maxEventsPerSession:MAX_EVENTS,maxSessions:MAX_SESSIONS,retentionHours:24},measurementNotes:['sourceAt is source updated_at, NOT game spawn or kill time.','audio_scheduled means AudioBufferSource.start returned, NOT measured speaker output.','Monotonic durations only compare events in the same page session.','Frozen/sleeping pages cannot record; gap is observed only after execution resumes.'],events:all}},
    clear(){try{for(const p of archives())env.storage.removeItem(p.key)}catch{storageOK=false}events=[];dirty=false;if(flushTimer)env.clearTimeout(flushTimer);flushTimer=undefined;emit()},
  };
}
const browserEnv = {
  id:()=>crypto.randomUUID(), now:()=>Date.now(), mono:()=>performance.now(),
  get storage(){return window.localStorage}, visibility:()=>document.visibilityState,online:()=>navigator.onLine,
  timeout:(f:any,ms:number)=>setTimeout(f,ms),clearTimeout:(id:any)=>clearTimeout(id),interval:(f:any,ms:number)=>setInterval(f,ms),clearInterval:(id:any)=>clearInterval(id),
  on:(event:string,fn:any)=>(event==='visibilitychange'?document:window).addEventListener(event,fn),off:(event:string,fn:any)=>(event==='visibilitychange'?document:window).removeEventListener(event,fn),
  timezone:()=>Intl.DateTimeFormat().resolvedOptions().timeZone,
  environment:()=>({language:navigator.language,browser:/Firefox\//.test(navigator.userAgent)?'Firefox':/Edg\//.test(navigator.userAgent)?'Edge':/Chrome\//.test(navigator.userAgent)?'Chromium':/Safari\//.test(navigator.userAgent)?'Safari':'Other',webLocks:!!navigator.locks,secureContext:window.isSecureContext}),
};
export const notifyDiag = createDiagnostics(browserEnv);
