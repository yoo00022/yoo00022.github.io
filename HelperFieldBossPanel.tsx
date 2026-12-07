import * as React from 'react';
import { helperFieldUpdate, helperFieldVoice, formatHelperFieldForecast, FIELD_HELPER_FRESH_MS } from './field-boss-model.mjs';
import { getHelperRealtimeClient } from './helper-realtime-client';
import { startRealtimeFeed } from './helper-realtime-feed.mjs';

type FieldEvent = { id: number; at: number; location: string };
type Props = { soundLanguage: 'tw' | 'jp'; soundEnabled: boolean; soundVolume: number;
  sourceUrl: string; sourceKey: string; voices: Record<string,string> };
export default function HelperFieldBossPanel(props: Props) {
  const settings = React.useRef(props); settings.current = props;
  const [last, setLast] = React.useState<FieldEvent | null>(null);
  const [connection, setConnection] = React.useState('連線中…');
  const [syncState, setSyncState] = React.useState('connecting');
  const [enabled, setEnabled] = React.useState(() => {
    try { return localStorage.getItem('helper-field-boss-enabled') !== 'false'; } catch { return true; }
  });
  const enabledRef = React.useRef(enabled); enabledRef.current = enabled;
  const [flashing, setFlashing] = React.useState(false);
  const [audioMessage, setAudioMessage] = React.useState('');
  const player = React.useRef<HTMLAudioElement | null>(null);
  const locationSpeech = React.useRef<SpeechSynthesisUtterance | null>(null);
  const locationDone = React.useRef<(() => void) | null>(null);
  React.useEffect(() => {
    // Stop the previous language; never append a second language after switching.
    player.current?.pause();
    if (locationSpeech.current) { window.speechSynthesis.cancel(); locationDone.current?.(); locationSpeech.current = null; }
  }, [props.soundLanguage]);
  React.useEffect(() => {
    if (player.current) player.current.volume = props.soundEnabled ? props.soundVolume / 100 : 0;
    if (!enabled || !props.soundEnabled) player.current?.pause();
    if ((!enabled || !props.soundEnabled || props.soundVolume === 0) && locationSpeech.current) {
      window.speechSynthesis.cancel(); locationDone.current?.(); locationSpeech.current = null;
    }
  }, [props.soundEnabled, props.soundVolume, enabled]);
  React.useEffect(() => {
    let stopped = false, inFlight = false, previousId: number | null = null;
    let flashUntil = 0;
    const pending: FieldEvent[] = [];
    let playing = false;
    let controller: AbortController | null = null;
    const bufferedRows: any[] = [];
    const allowed = () => enabledRef.current && settings.current.soundEnabled && settings.current.soundVolume > 0;
    const announce = async () => {
      if (stopped || playing) return;
      playing = true;
      try {
        while (!stopped && pending.length) {
          const event = pending[0];
          if (!allowed() || Date.now() - event.at >= FIELD_HELPER_FRESH_MS) { pending.shift(); continue; }
          const claim = async () => {
            const key = `helper-field-boss-played:${event.id}`;
            try { if (localStorage.getItem(key)) return true; } catch {}
            if (stopped || !allowed()) return true;
            const language = settings.current.soundLanguage;
            const voice = helperFieldVoice(language, event.location);
            const audio = new Audio(settings.current.voices[voice.asset]);
            player.current = audio; audio.volume = settings.current.soundVolume / 100;
            const finished = new Promise<void>(resolve => { audio.onended = () => resolve(); audio.onerror = () => resolve(); audio.onpause = () => resolve(); });
            try { await audio.play(); } catch { setAudioMessage('請點擊畫面啟用野王播報'); return false; }
            try { localStorage.setItem(key, '1'); } catch {}
            setAudioMessage('');
            await finished;
            if (!stopped && allowed() && settings.current.soundLanguage === language && 'speechSynthesis' in window) {
              const speech = new SpeechSynthesisUtterance(voice.text);
              speech.lang = voice.lang; speech.volume = settings.current.soundVolume / 100;
              const selectedVoice = window.speechSynthesis.getVoices().find(v => v.lang === voice.lang)
                || window.speechSynthesis.getVoices().find(v => v.lang.startsWith(voice.lang.slice(0,2)));
              // Do not fall back to another language when the OS lacks this voice.
              if (selectedVoice) {
                speech.voice = selectedVoice; locationSpeech.current = speech;
                await new Promise<void>(resolve => {
                  const finish = () => { if (locationSpeech.current === speech) { locationSpeech.current = null; locationDone.current = null; } resolve(); };
                  locationDone.current = finish;
                  speech.onend = finish; speech.onerror = finish;
                  window.speechSynthesis.speak(speech);
                });
              }
            }
            return true;
          };
          const played = navigator.locks ? await navigator.locks.request('helper-field-boss-audio', claim) : await claim();
          if (!played) break;
          pending.shift();
        }
      } finally { playing = false; }
    };
    const consume = (rows: any[]) => {
      const update = helperFieldUpdate(previousId, rows, Date.now());
      previousId = update.nextId;
      if (update.last) setLast(old => !old || update.last.id >= old.id ? update.last : old);
      if (update.events.length) {
        flashUntil = Date.now() + 300000; setFlashing(true);
        pending.push(...update.events); void announce();
      }
    };
    const refresh = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      const requestController = new AbortController();
      controller = requestController;
      const timeout = setTimeout(() => requestController.abort(), 15000);
      try {
        const response = await fetch(`${settings.current.sourceUrl}/rest/v1/field_boss_log?select=id,time,location&order=id.desc&limit=20`, {
          headers: { apikey: settings.current.sourceKey, Authorization: `Bearer ${settings.current.sourceKey}` },
          cache: 'no-store', signal: requestController.signal,
        });
        if (!response.ok) throw new Error('API unavailable');
        const rows = await response.json(); if (!Array.isArray(rows)) throw new Error('Invalid response');
        if (stopped) return;
        consume(rows);
        if (bufferedRows.length) consume(bufferedRows.splice(0));
        setConnection('');
        return true;
      } catch { if (!stopped) setConnection('小助手資料暫時無法取得，正在重試'); return false; }
      finally { clearTimeout(timeout); controller = null; inFlight = false; }
    };
    const retryAudio = () => { void announce(); };
    const onVisible = () => { if (document.visibilityState === 'visible') void announce(); };
    const clock = setInterval(() => {
      if (flashUntil && Date.now() >= flashUntil) { flashUntil = 0; setFlashing(false); }
      void announce();
    }, 1000);
    const stopFeed = startRealtimeFeed({
      client: getHelperRealtimeClient(settings.current.sourceUrl, settings.current.sourceKey),
      table: 'field_boss_log', refresh,
      onState: state => { if (!stopped) { setSyncState(state); setConnection(state === 'realtime' ? '' : '野外首領即時連線中斷，正在重新連線'); } },
      onRow: row => {
        if (previousId === null) { if (bufferedRows.length < 100) bufferedRows.push(row); }
        else consume([row]);
      },
    });
    document.addEventListener('pointerdown', retryAudio);
    document.addEventListener('keydown', retryAudio);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true; stopFeed(); controller?.abort(); clearInterval(clock);
      player.current?.pause(); player.current = null;
      if (locationSpeech.current) { window.speechSynthesis.cancel(); locationDone.current?.(); locationSpeech.current = null; }
      document.removeEventListener('pointerdown', retryAudio); document.removeEventListener('keydown', retryAudio);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return <aside className="helper-field-panel morandi-panel" data-sync-state={syncState}>
    <style>{`.helper-field-panel{flex:0 0 306px;width:306px;max-width:100%;padding:20px;border-radius:2rem;border-left:7px solid #deb14c}.helper-field-panel h2{margin:0 0 14px;color:#a47d32;font-size:23px;font-weight:900}.helper-field-entry{padding:12px;margin-top:10px;border:1px solid #deb14c40;border-radius:16px}.helper-field-entry.alert{border:2px solid #f87171;animation:helper-field-flash 1.8s ease-in-out infinite}.helper-field-entry time{display:block;font-family:monospace;font-size:32px;color:#d99a19;font-weight:900;margin:8px 0}.helper-field-entry strong{display:block;font-size:20px;margin:8px 0}.helper-field-panel p{font-size:14px;color:#978568}@keyframes helper-field-flash{50%{background:#ef444426;box-shadow:0 0 0 3px #ef444480}}@media(prefers-reduced-motion:reduce){.helper-field-entry.alert{animation:none}}@media(max-width:1023px){.helper-field-panel{width:100%;flex-basis:auto}}`}</style>
    <style>{`
      .helper-voice-row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;min-height:44px}
      .helper-voice-label{font-size:16px;font-weight:700}
      .helper-voice-control{display:flex;align-items:center;gap:8px}
      .helper-voice-state{font-size:14px;color:var(--morandi-text,#50483d)}
      .helper-voice-switch{display:inline-flex;align-items:center;justify-content:center;width:60px;height:44px;padding:0;border:0;background:transparent;cursor:pointer;border-radius:12px;flex:none;-webkit-tap-highlight-color:transparent}
      .helper-voice-track{position:relative;display:block;width:56px;height:32px;border-radius:999px;background:#e5e5ea;box-shadow:inset 0 0 0 1px #949499;transition:background-color .18s ease-out}
      .helper-voice-thumb{position:absolute;top:2px;left:2px;width:28px;height:28px;border-radius:50%;background:#fff;box-shadow:0 2px 4px #0003;transition:transform .18s ease-out}
      .helper-voice-switch[aria-checked="true"] .helper-voice-track{background:#34c759;box-shadow:inset 0 0 0 1px #248a3d}
      .helper-voice-switch[aria-checked="true"] .helper-voice-thumb{transform:translateX(24px)}
      .helper-voice-switch:focus-visible{outline:3px solid #a47d32;outline-offset:3px}
      .helper-voice-switch:hover .helper-voice-track{filter:brightness(.97)}
      .helper-voice-switch:active .helper-voice-thumb{box-shadow:0 1px 2px #0003}
      .helper-field-previous-label{display:block;margin-top:10px;font-size:14px;color:#756548}
      .helper-field-forecast{margin-top:14px;padding-top:12px;border-top:1px solid #deb14c40}
      .helper-field-forecast-label{display:block;font-size:14px;font-weight:700;color:#756548}
      .helper-field-forecast-range{display:block;margin-top:6px;font-size:20px;font-weight:800;color:var(--morandi-text,#50483d);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
      @media(prefers-reduced-motion:reduce){.helper-voice-track,.helper-voice-thumb{transition:none}}
    `}</style>
    <h2>⚡ 野外首領</h2>
    <section className={`helper-field-entry${flashing ? ' alert' : ''}`}>
      <div>仙幻島</div>
      {last ? <>
        <span className="helper-field-previous-label">上一隻通報時間</span>
        <time>{new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(last.at)}</time>
        <strong>{last.location}</strong>
        <div className="helper-field-forecast"><span className="helper-field-forecast-label">下一隻預測時間</span><span className="helper-field-forecast-range">{formatHelperFieldForecast(last.at)}</span></div>
        <p>預測僅供參考，王出會有網頁播報</p>
      </> : <p>等待小助手資料</p>}
      <div className="helper-voice-row">
        <span className="helper-voice-label">語音播報</span>
        <div className="helper-voice-control">
          <span className="helper-voice-state" aria-hidden="true">{enabled ? '開啟' : '關閉'}</span>
          <button type="button" role="switch" aria-label="野外首領語音" aria-checked={enabled} className="helper-voice-switch" onClick={() => {
            const next = !enabled; setEnabled(next);
            try { localStorage.setItem('helper-field-boss-enabled',String(next)); } catch {}
          }}><span className="helper-voice-track" aria-hidden="true"><span className="helper-voice-thumb"/></span></button>
        </div>
      </div>
      {flashing && <button type="button" onClick={() => setFlashing(false)}>停止閃爍</button>}
    </section>
    
    {connection && <p role="status">{connection}</p>}{audioMessage && <p role="status">{audioMessage}</p>}
  </aside>;
}
