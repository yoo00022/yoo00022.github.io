import React, { useState, useEffect, useMemo, useRef } from "react";
import { BossChannel, RESPAWN_CONFIG, TimerStatus } from "../types";
import {
  Clock,
  Send,
  Trash2,
  Zap,
  CheckCircle2,
  History,
  X,
  AlertTriangle,
  Eye,
  ShieldCheck,
  UserX,
  Megaphone,
  AlertCircle,
} from "lucide-react";

interface Props {
  channel: BossChannel;
  currentUserId: string;
  isAdmin: boolean;
  onUpdate: (
    id: number,
    timestamp: number | null,
    thunderTime?: number | null,
  ) => void;
  onUpdateSupervisor: (
    id: number,
    userId: string,
    action: "JOIN" | "LEAVE",
  ) => void;
  onTriggerGlobalAlert: (id: number, userId: string) => void;
  onClearAlert?: (id: number) => void;
  onStopAlert?: () => void;
  onDeleteHistoryItem: (channelId: number, recordId: number) => void;
  onWindowAlert: () => void;
  onBossAlert: (id: number) => void;
  onUpdateTimeInaccuracy: (id: number, isInaccurate: boolean) => void;
  onOpenHistory?: () => void;
  onDelete?: () => void;
  now: number;
}

const ChannelCard: React.FC<Props> = ({
  channel,
  currentUserId,
  isAdmin,
  onUpdate,
  onUpdateSupervisor,
  onTriggerGlobalAlert,
  onClearAlert,
  onStopAlert,
  onDeleteHistoryItem,
  onWindowAlert,
  onBossAlert,
  onUpdateTimeInaccuracy,
  onOpenHistory,
  onDelete,
  now,
}) => {
  const apiManaged = channel.id >= 1 && channel.id <= 3;
  const [showHistory, setShowHistory] = useState(false);
  const [showConfirm, setShowConfirm] = useState<
    "NOW" | "MANUAL" | "THUNDER" | null
  >(null);
  const [hasAlerted, setHasAlerted] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const prevAlertTimeRef = useRef<number | null>(channel.lastAlertTime || null);
  const isInitialMountRef = useRef(true);

  const [selH, setSelH] = useState("00");
  const [selM, setSelM] = useState("00");
  const [selS, setSelS] = useState("00");
  const [timeError, setTimeError] = useState<string | null>(null);

  // 衍生出最新的擊殺紀錄，確保 UI 顯示與歷史紀錄清單同步
  // 解決刪除歷史紀錄後，畫面上的「上次擊殺時間」與倒數計時沒有跟著連動的問題
  const latestRecord = useMemo(() => {
    // A restored history response may be older than the independently synced time.
    const history = (channel.history || []).filter(
      (r) => Number.isFinite(r.time) && r.time > 0,
    );
    const newest = [...history].sort((a, b) => b.time - a.time)[0];
    const synced = channel.lastKillTime;
    if (
      typeof synced === "number" &&
      Number.isFinite(synced) &&
      synced > 0 &&
      (!newest || synced >= newest.time)
    ) {
      return { time: synced, killerId: channel.lastKillerId };
    }
    return newest
      ? { time: newest.time, killerId: newest.killerId }
      : { time: null, killerId: null };
  }, [channel.history, channel.lastKillTime, channel.lastKillerId]);

  const stats = useMemo(() => {
    if (!latestRecord.time) return null;
    const windowStartTime =
      latestRecord.time + RESPAWN_CONFIG.MIN_HOURS * 60 * 60 * 1000;
    const windowEndTime =
      latestRecord.time + RESPAWN_CONFIG.MAX_HOURS * 60 * 60 * 1000;

    let status: TimerStatus;
    let diff = 0;
    let progress = 0;

    if (now < windowStartTime) {
      status = {
        status: "WAITING",
        color: "text-[#8FA6AC]",
        label: "🍃 冷卻中",
      };
      diff = windowStartTime - now;
    } else if (now <= windowEndTime) {
      status = {
        status: "WINDOW_OPEN",
        color: "text-red-500 font-black animate-pulse",
        label: "⚔️ 視窗開啟中",
      };
      diff = windowEndTime - now;
      const totalWindow = windowEndTime - windowStartTime;
      progress = ((now - windowStartTime) / totalWindow) * 100;
    } else {
      status = {
        status: "OVERDUE",
        color: "text-red-400 animate-pulse text-sm md:text-base",
        label: "🌫️ 時間丟失中",
      };
      diff = 0;
      progress = 100;
    }

    return { windowStartTime, windowEndTime, status, diff, progress };
  }, [latestRecord.time, now]);

  // 1. 開窗或時間丟失自動提醒 (wow.mp3)
  useEffect(() => {
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      if (
        stats?.status.status === "WINDOW_OPEN" ||
        stats?.status.status === "OVERDUE"
      ) {
        setHasAlerted(true);
      }
      return;
    }
    if (
      (stats?.status.status === "WINDOW_OPEN" ||
        stats?.status.status === "OVERDUE") &&
      !hasAlerted
    ) {
      onWindowAlert();
      setHasAlerted(true);
    }
    if (stats?.status.status === "WAITING" || !latestRecord.time) {
      setHasAlerted(false);
    }
  }, [stats?.status.status, hasAlerted, onWindowAlert, latestRecord.time]);

  // 2. 全域同步警報 (Xs.mp3)
  useEffect(() => {
    // 當 lastAlertTime 存在且與前一次不同時，觸發警報
    if (channel.lastAlertTime) {
      if (channel.lastAlertTime !== prevAlertTimeRef.current) {
        onBossAlert(channel.id);
        prevAlertTimeRef.current = channel.lastAlertTime;
      }
    } else {
      // 當 lastAlertTime 從有變無 (null) 時，觸發停止音效
      if (prevAlertTimeRef.current !== null) {
        onStopAlert?.();
        prevAlertTimeRef.current = null;
      }
    }
  }, [channel.lastAlertTime, onBossAlert, onStopAlert, channel.id]);

  // 統一判斷當前使用者是否為該線監督人，增加型別安全性與容錯
  const isCurrentUserSupervisor = useMemo(() => {
    return (channel.supervisorIds || []).some(
      (id) =>
        String(id).trim().toLowerCase() ===
        String(currentUserId).trim().toLowerCase(),
    );
  }, [channel.supervisorIds, currentUserId]);

  // 判斷目前是否處於「王出了」的有效警報狀態 (警報時間晚於上次擊殺時間)
  // 必須放在 useEffect 之前定義，避免 ReferenceError
  const isAlertActive = useMemo(() => {
    return !!(
      channel.lastAlertTime &&
      (!latestRecord.time || channel.lastAlertTime > latestRecord.time)
    );
  }, [channel.lastAlertTime, latestRecord.time]);

  // 5分鐘全域冷卻邏輯判斷
  const cooldownMs = 5 * 60 * 1000;
  const remainingCooldown = useMemo(() => {
    if (!channel.lastAlertTime) return 0;
    const diff = channel.lastAlertTime + cooldownMs - now;
    return diff > 0 ? diff : 0;
  }, [channel.lastAlertTime, now]);

  // 修正：確保閃爍狀態與警報活性 (isAlertActive) 緊密同步
  useEffect(() => {
    setIsFlashing(isAlertActive);
  }, [isAlertActive]);

  const TZ = "Asia/Taipei";
  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString("zh-TW", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: TZ,
    });
  const formatDate = (ts: number) => {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone: TZ,
      month: "numeric",
      day: "numeric",
    }).formatToParts(new Date(ts));
    const month = parts.find((p) => p.type === "month")!.value;
    const day = parts.find((p) => p.type === "day")!.value;
    return `${month}/${day}`;
  };

  const formatCountdown = (ms: number) => {
    const totalSec = Math.floor(Math.max(0, ms) / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const renderPickerOptions = (max: number) =>
    Array.from({ length: max }, (_, i) => {
      const v = i.toString().padStart(2, "0");
      return (
        <option key={v} value={v} className="bg-white dark:bg-zinc-800">
          {v}
        </option>
      );
    });

  const canDeleteRecord = (killerId: string | null) => {
    if (isAdmin) return true;
    if (!killerId || !currentUserId) return false;
    return killerId.trim().toLowerCase() === currentUserId.trim().toLowerCase();
  };

  const handleRegisterSupervisor = () => {
    const normalizedCurrentId = String(currentUserId).trim().toLowerCase();

    // 處理「取消監督」時的警報同步邏輯 (需求 ③)
    if (isCurrentUserSupervisor && isAlertActive) {
      const isAlerter =
        channel.lastAlertUserId &&
        String(channel.lastAlertUserId).trim().toLowerCase() ===
          normalizedCurrentId;

      const currentSupervisors = channel.supervisorIds || [];
      const isOnlySupervisor = currentSupervisors.length === 1;

      // 符合以下任一條件即清空全域警報：
      // 1. 我是當初的報時者
      // 2. 我是該頻道的最後一個監督人
      if (isAlerter || isOnlySupervisor) {
        // 這裡發送請求到 Supabase 將 last_alert_time 設為 null
        onClearAlert?.(channel.id);
      }
    }

    // 需求 ①：透過 RPC 動作類型進行同步，解決覆蓋問題
    const action = isCurrentUserSupervisor ? "LEAVE" : "JOIN";
    onUpdateSupervisor(channel.id, currentUserId, action);
  };

  const handleBossSpawned = (e: React.MouseEvent) => {
    // 問題 ② 解決方案：防止事件冒泡到卡片容器
    e.stopPropagation();

    // 防護：五分鐘冷卻
    if (remainingCooldown > 0) {
      alert(`通報冷卻中，請等待 ${Math.ceil(remainingCooldown / 1000)} 秒`);
      return;
    }

    // 報時的時候傳入當前使用者 ID，以便後續判斷取消權限
    onTriggerGlobalAlert(channel.id, currentUserId);
  };

  return (
    <div
      className={`morandi-panel rounded-[2.75rem] flex flex-col transition-all duration-300 overflow-hidden relative shadow-lg border-2 dark:bg-zinc-900 ${
        isFlashing
          ? "animate-flash-alert"
          : stats?.status.status === "WINDOW_OPEN"
            ? "border-red-400 ring-4 ring-red-400/10"
            : "border-gray-100 dark:border-zinc-800"
      }`}
      onClick={() => !apiManaged && isFlashing && setIsFlashing(false)}
    >
      {isFlashing && (
        <div className="absolute inset-0 bg-red-500/10 pointer-events-none z-40 animate-pulse"></div>
      )}
      <div
        className={`p-4 md:p-5 flex justify-between items-center ${stats?.status.status === "WINDOW_OPEN" || stats?.status.status === "OVERDUE" ? "bg-red-400/5" : "bg-gray-50/50 dark:bg-zinc-800/50"}`}
      >
        <div className="flex items-center gap-3 md:gap-4">
          <div
            className={`w-11 h-11 md:w-14 md:h-14 rounded-2xl flex items-center justify-center text-xl md:text-2xl font-black shadow-md transition-all ${stats?.status.status === "WINDOW_OPEN" || stats?.status.status === "OVERDUE" ? "bg-red-500 text-white rotate-3" : "bg-white dark:bg-zinc-800 text-[#8FA6AC] border dark:border-zinc-700"}`}
          >
            {channel.id}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg md:text-xl font-black text-morandi-text leading-tight">
                {channel.name}
              </h3>
              {channel.isTimeInaccurate && (
                <div className="flex items-center gap-1 px-2 py-0.5 bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 rounded-full border border-amber-200 dark:border-amber-800 animate-bounce">
                  <AlertCircle className="w-3 h-3" />
                  <span className="text-[9px] font-black uppercase tracking-tighter">
                    時間不準
                  </span>
                </div>
              )}
            </div>
            <span
              className={`font-black uppercase tracking-[0.1em] ${stats?.status.color}`}
            >
              {stats?.status.label || "🔍 情報待輸入"}
            </span>
          </div>
        </div>
        <div className="flex gap-2">
          {isAdmin && onDelete && (
            <button
              onClick={onDelete}
              className="p-3 rounded-xl border-2 shadow-sm transition-all bg-red-50 dark:bg-red-900/20 text-red-400 border-red-200 dark:border-red-800 hover:bg-red-100 dark:hover:bg-red-800/40 hover:text-red-600"
              title={`刪除 ${channel.name}`}
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
          {stats?.status.status === "WINDOW_OPEN" && (
            <button
              onClick={() =>
                onUpdateTimeInaccuracy(channel.id, !channel.isTimeInaccurate)
              }
              className={`p-3 rounded-xl border-2 shadow-sm transition-all flex items-center gap-2 ${channel.isTimeInaccurate ? "bg-amber-500 text-white border-amber-500" : "bg-white dark:bg-zinc-800 text-gray-300 hover:text-amber-500 dark:border-zinc-700"}`}
              title="時間可能不準"
            >
              <AlertTriangle className="w-5 h-5" />
              <span className="text-[10px] font-black hidden sm:inline">
                時間不準?
              </span>
            </button>
          )}
          <button
            onClick={() => {
              const next = !showHistory;
              setShowHistory(next);
              if (next) onOpenHistory?.();
            }}
            className={`p-3 rounded-xl border-2 shadow-sm transition-all ${showHistory ? "bg-[#8FA6AC] text-white border-[#8FA6AC]" : "bg-white dark:bg-zinc-800 text-gray-300 hover:text-[#8FA6AC] dark:border-zinc-700"}`}
          >
            <History className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="p-4 md:p-5 space-y-4 md:space-y-5 flex-1 flex flex-col">
        {showHistory && (
          <div className="bg-gray-100 dark:bg-zinc-800 rounded-2xl p-3 md:p-4 border dark:border-zinc-700 shadow-inner animate-in slide-in-from-top-4 duration-300 relative z-10">
            <div className="flex justify-between items-center mb-4 border-b border-gray-200 dark:border-zinc-700 pb-2">
              <h4 className="text-[13px] font-black text-[#8FA6AC] uppercase tracking-[0.2em]">
                📜 重生紀錄
              </h4>
              <button
                onClick={() => setShowHistory(false)}
                className="p-1 hover:bg-gray-200 dark:hover:bg-zinc-700 rounded-full transition-colors"
              >
                <X className="w-4 h-4 text-gray-400 hover:text-red-500" />
              </button>
            </div>
            <div className="space-y-2.5 max-h-[180px] overflow-y-auto pr-1 scrollbar-thin">
              {(channel.history || []).length === 0 ? (
                <p className="text-center py-6 text-gray-300 text-sm font-black italic">
                  無數據
                </p>
              ) : (
                (channel.history || []).map((h, i) => (
                  <div
                    key={h.id ?? h.time}
                    className="bg-white dark:bg-zinc-900 p-3 rounded-xl flex justify-between items-center border dark:border-zinc-700 shadow-xs hover:border-[#8FA6AC]/30 transition-all"
                  >
                    <div className="flex flex-col w-full">
                      {/* 確保這一層有 w-full，否則 ml-auto 會沒空間推 */}
                      <div className="flex items-center gap-2 w-full">
                        {/* 1. 日期 */}
                        <span className="whitespace-nowrap shrink-0 text-[16px] font-black text-[#8FA6AC] w-[40px]">
                          {formatDate(h.time)}
                        </span>

                        {/* 2. 時間 */}
                        <p className="whitespace-nowrap shrink-0 text-[20px] font-mono-bold text-morandi-text w-[100px]">
                          {formatTime(h.time)}
                        </p>

                        {/* 3. Killer ID：改為 max-w 並處理內部文字大小 */}
                        <p
                          className={`ml-auto whitespace-nowrap px-2 py-0.5 rounded-md border max-w-[135px] truncate ${
                            canDeleteRecord(h.killerId)
                              ? "bg-[#B48A8A]/10 text-[#B48A8A] border-[#B48A8A]/20"
                              : "text-[#8FA6AC] bg-gray-50 dark:bg-zinc-800 dark:border-zinc-700"
                          }`}
                        >
                          {/* 使用 span 單獨設定前綴文字大小 */}
                          <span className="text-[10px] opacity-80">
                            🕵️ BY:{" "}
                          </span>
                          <span className="text-[13px] font-black">
                            {h.killerId}
                          </span>
                        </p>
                      </div>
                    </div>
                    {canDeleteRecord(h.killerId) && h.id !== undefined && (
                      <button
                        onClick={() => {
                          if (confirm(`確定刪除此筆紀錄？`))
                            onDeleteHistoryItem(channel.id, h.id!);
                        }}
                        className="text-red-300 hover:text-red-500 p-2 rounded-xl transition-all hover:bg-red-50 dark:hover:bg-red-900/20"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {!latestRecord.time ? (
          <div className="h-[140px] md:h-[170px] bg-gray-50 dark:bg-zinc-800/50 rounded-[2rem] border-4 border-dashed border-gray-200 dark:border-zinc-700 flex flex-col items-center justify-center opacity-40">
            <Clock className="w-12 h-12 mb-3 text-[#8FA6AC] animate-pulse" />
            <p className="text-sm font-black tracking-[0.3em] uppercase text-[#8FA6AC]">
              等待偵查情報
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 flex-1 flex flex-col">
            <div
              className={`p-3 md:p-5 rounded-[2rem] border-2 text-center shadow-inner flex flex-col justify-center relative overflow-hidden transition-all ${stats!.status.status === "WINDOW_OPEN" || stats!.status.status === "OVERDUE" ? "bg-red-400/5 border-red-400/20" : "bg-gray-50 dark:bg-zinc-800/50 border-gray-100 dark:border-zinc-700"}`}
            >
              <p className="text-[14px] font-black text-[#8FA6AC] uppercase tracking-[0.2em] mb-2">
                {stats!.status.status === "WAITING"
                  ? "⏳ 視窗開啟倒數"
                  : stats!.status.status === "WINDOW_OPEN"
                    ? "🔥 視窗關閉倒數"
                    : "🌫️ 時間丟失中"}
              </p>
              <div className="flex justify-center w-full">
                <p
                  className={`text-3xl md:text-5xl xl:text-6xl font-mono-bold leading-tight tabular-nums tracking-tighter ${stats!.status.color}`}
                >
                  {formatCountdown(stats!.diff)}
                </p>
              </div>

              {stats!.status.status === "WINDOW_OPEN" && (
                <div className="mt-4 w-full">
                  <div className="h-2 w-full bg-gray-200 dark:bg-zinc-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-red-400 transition-all duration-1000"
                      style={{ width: `${stats!.progress}%` }}
                    ></div>
                  </div>
                  <p className="text-[9px] md:text-[10px] font-black text-red-400 mt-1.5 uppercase tracking-widest">
                    視窗進度: {Math.round(stats!.progress)}%
                  </p>
                </div>
              )}
            </div>

            {!apiManaged &&
              (stats!.status.status === "WINDOW_OPEN" ||
                stats!.status.status === "OVERDUE") && (
                <div
                  className={`p-3 rounded-3xl border-2 flex flex-col gap-2.5 transition-all shadow-md ${(channel.supervisorIds?.length || 0) > 0 ? "bg-green-50/50 border-green-200 dark:bg-green-900/10 dark:border-green-800" : "bg-gray-50 dark:bg-zinc-800/50 border-gray-100 dark:border-zinc-700"}`}
                >
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2.5">
                      {(channel.supervisorIds?.length || 0) > 0 ? (
                        <ShieldCheck className="w-5 h-5 md:w-6 md:h-6 text-green-500" />
                      ) : (
                        <Eye className="w-5 h-5 md:w-6 md:h-6 text-gray-400 animate-pulse" />
                      )}
                      <div className="flex flex-col">
                        <span
                          className={`text-[13px] font-black tracking-widest ${(channel.supervisorIds?.length || 0) > 0 ? "text-green-600" : "text-gray-400"}`}
                        >
                          監督人
                        </span>
                        <div className="flex flex-wrap gap-1 mt-0">
                          {(channel.supervisorIds?.length || 0) > 0 ? (
                            channel.supervisorIds?.map((id) => (
                              <span
                                key={id}
                                className="text-xs font-black bg-white/80 dark:bg-zinc-800 px-2 py-0.5 rounded-lg border dark:border-zinc-700 text-morandi-text shadow-sm"
                              >
                                {id}
                              </span>
                            ))
                          ) : (
                            <span className="text-sm md:text-base font-black text-gray-300 italic">
                              無人登記
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {isAlertActive &&
                      (channel.supervisorIds?.length || 0) > 0 && (
                        <div className="hidden sm:flex flex-col items-end px-4 border-l-2 border-gray-100 dark:border-zinc-800 mx-2 animate-in fade-in slide-in-from-right-2">
                          <div className="flex items-center gap-1.5 text-red-500 animate-pulse">
                            {/* <Megaphone className="w-3.5 h-3.5" /> */}
                            <span className="text-[10px] font-black uppercase tracking-widest">
                              按下時間
                            </span>
                          </div>
                          <span className="text-base font-mono-bold text-morandi-text leading-none mt-1">
                            {formatTime(channel.lastAlertTime)}
                          </span>
                        </div>
                      )}
                    <div className="flex gap-2">
                      <button
                        onClick={handleRegisterSupervisor}
                        className={`px-4 py-2 rounded-2xl text-[11px] font-black transition-all shadow-sm flex items-center gap-2 ${isCurrentUserSupervisor ? "bg-red-50 text-red-500 hover:bg-red-100 dark:bg-red-900/20" : "bg-[#8FA6AC] text-white hover:bg-[#7D949A]"}`}
                      >
                        {isCurrentUserSupervisor ? (
                          <>
                            <UserX className="w-4 h-4" /> 取消
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-4 h-4" /> 我在這線
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {(isCurrentUserSupervisor || isAdmin) && (
                    <button
                      disabled={remainingCooldown > 0}
                      onClick={(e) => handleBossSpawned(e)}
                      className={`w-full py-3 md:py-4 rounded-2xl font-black text-base md:text-lg flex items-center justify-center gap-3 shadow-lg active:scale-95 transition-all border-b-4 border-black/10 ${
                        remainingCooldown > 0
                          ? "bg-gray-400 cursor-not-allowed opacity-70"
                          : "bg-[#B48A8A] text-white shadow-[#B48A8A]/30 animate-pulse"
                      }`}
                    >
                      <Megaphone className="w-6 h-6" />
                      {remainingCooldown > 0
                        ? `冷卻中 (${Math.ceil(remainingCooldown / 1000)}s)`
                        : "王出了！"}
                    </button>
                  )}
                </div>
              )}

            <div className="space-y-3">
              <div className="bg-white dark:bg-zinc-800 p-3 md:p-4 rounded-2xl border-2 border-gray-100 dark:border-zinc-700 shadow-sm flex justify-between items-center">
                <div>
                  <p className="text-[13px] font-black text-[#8FA6AC] uppercase tracking-wider mb-1">
                    🩸 上次擊殺時間
                  </p>
                  <p className="text-lg md:text-xl font-mono-bold text-morandi-text leading-none tracking-tight">
                    {formatTime(latestRecord.time!)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[13px] font-black text-[#8FA6AC] uppercase tracking-wider mb-1">
                    📡 通報浣力
                  </p>
                  <span className="bg-[#8FA6AC]/5 dark:bg-zinc-700/50 px-3 py-1 rounded-lg font-black text-[12px] text-morandi-text border border-[#8FA6AC]/10">
                    {latestRecord.killerId}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white dark:bg-zinc-800 p-3 rounded-2xl border-2 border-gray-50 dark:border-zinc-700 shadow-sm text-center">
                  <p className="text-[13px] font-black text-[#8FA6AC] uppercase mb-1 tracking-tight">
                    🌱 重生視窗開啟 <span className="text-[10px]">( +2H )</span>
                  </p>
                  <p className="text-base md:text-lg font-mono-bold text-[#8FA6AC]">
                    {formatTime(stats!.windowStartTime)}
                  </p>
                </div>
                <div className="bg-white dark:bg-zinc-800 p-3 rounded-2xl border-2 border-red-50 dark:border-red-900/30 shadow-sm text-center">
                  <p className="text-[13px] font-black text-red-400 uppercase mb-1 tracking-tight">
                    💀 重生視窗關閉 <span className="text-[10px]">( +5H )</span>
                  </p>
                  <p className="text-base md:text-lg font-mono-bold text-red-500">
                    {formatTime(stats!.windowEndTime)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {apiManaged && !isAdmin ? (
          <div className="mt-auto pt-3 border-t-2 border-gray-50 dark:border-zinc-800 text-sm font-bold text-[#8FA6AC]">
            {isAlertActive
              ? "⚡ API 已通報出王，等待擊殺回報"
              : "📡 API 自動通報・擊殺時間由伺服器同步"}
          </div>
        ) : (
          <div className="space-y-2 mt-auto pt-3 border-t-2 border-gray-50 dark:border-zinc-800">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const now = Date.now();
                const twParts = new Intl.DateTimeFormat("en", {
                  timeZone: "Asia/Taipei",
                  year: "numeric",
                  month: "2-digit",
                  day: "2-digit",
                }).formatToParts(new Date(now));
                const y = twParts.find((p) => p.type === "year")!.value;
                const mo = twParts.find((p) => p.type === "month")!.value;
                const dy = twParts.find((p) => p.type === "day")!.value;
                const twStr = `${y}-${mo}-${dy}T${selH.padStart(2, "0")}:${selM.padStart(2, "0")}:${selS.padStart(2, "0")}+08:00`;
                const ts = new Date(twStr).getTime();
                if (ts > now) {
                  const tsYesterday = ts - 24 * 60 * 60 * 1000;
                  if (now - tsYesterday > 6 * 60 * 60 * 1000) {
                    setTimeError("不能輸入未來時間");
                    return;
                  }
                }
                setTimeError(null);
                setShowConfirm("MANUAL");
              }}
              className="space-y-2"
            >
              <div className="px-1 flex items-center justify-between">
                <span className="text-[13px] font-black text-[#8FA6AC] uppercase tracking-widest">
                  ⚔️ 擊殺時間 (手動)
                </span>
                {timeError && (
                  <span className="text-[11px] font-black text-red-500 animate-in fade-in">
                    ⚠ {timeError}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <div className="flex-1 flex gap-2 bg-gray-50 dark:bg-zinc-800 p-2.5 rounded-2xl border-2 border-gray-100 dark:border-zinc-700 shadow-inner items-center justify-center">
                  <select
                    value={selH}
                    onChange={(e) => {
                      setSelH(e.target.value);
                      setTimeError(null);
                    }}
                    className="bg-transparent text-lg md:text-xl font-mono-bold outline-none cursor-pointer appearance-none text-morandi-text"
                  >
                    {renderPickerOptions(24)}
                  </select>
                  <span className="text-base md:text-lg font-mono-bold text-gray-300">
                    :
                  </span>
                  <select
                    value={selM}
                    onChange={(e) => {
                      setSelM(e.target.value);
                      setTimeError(null);
                    }}
                    className="bg-transparent text-lg md:text-xl font-mono-bold outline-none cursor-pointer appearance-none text-morandi-text"
                  >
                    {renderPickerOptions(60)}
                  </select>
                  <span className="text-base md:text-lg font-mono-bold text-gray-300">
                    :
                  </span>
                  <select
                    value={selS}
                    onChange={(e) => {
                      setSelS(e.target.value);
                      setTimeError(null);
                    }}
                    className="bg-transparent text-lg md:text-xl font-mono-bold outline-none cursor-pointer appearance-none text-morandi-text"
                  >
                    {renderPickerOptions(60)}
                  </select>
                </div>
                <button
                  type="submit"
                  className="bg-white dark:bg-zinc-800 hover:bg-gray-50 dark:hover:bg-zinc-700 px-3 rounded-2xl border-2 border-gray-100 dark:border-zinc-700 active:scale-95 transition-all shadow-md flex items-center justify-center"
                >
                  <Send className="w-5 h-5 text-[#8FA6AC]" />
                </button>
              </div>
            </form>

            <div className="flex gap-2">
              <button
                onClick={() => setShowConfirm("NOW")}
                className="flex-1 bg-[#8FA6AC] hover:bg-[#7D949A] text-white font-black py-3 rounded-[1.5rem] text-base md:text-lg shadow-xl flex items-center justify-center gap-2.5 active:scale-95 transition-all border-b-4 border-black/10"
              >
                <Zap className="w-5 h-5" fill="white" /> 💥 擊殺時間
              </button>
              {isAdmin && !apiManaged && (
                <button
                  onClick={() => {
                    if (confirm("確定重設此頻道計時？"))
                      onUpdate(channel.id, null);
                  }}
                  className="p-3.5 bg-white dark:bg-zinc-800 border-2 border-gray-100 dark:border-zinc-700 text-gray-200 hover:text-red-400 hover:border-red-100 rounded-[1.5rem] shadow-md active:scale-90 transition-all flex items-center justify-center"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {(!apiManaged || isAdmin) && showConfirm && (
        <div className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm flex items-center justify-center p-8">
          <div className="morandi-panel w-full max-sm p-10 rounded-[3rem] text-center shadow-2xl animate-in zoom-in-95 relative overflow-hidden dark:bg-zinc-900">
            <div className="absolute top-0 left-0 w-full h-1 bg-[#8FA6AC]"></div>
            <div className="w-20 h-20 bg-[#8FA6AC]/10 text-[#8FA6AC] rounded-full flex items-center justify-center mx-auto mb-8 border-4 border-[#8FA6AC]/20">
              <CheckCircle2 className="w-12 h-12" />
            </div>
            <h4 className="text-2xl font-black text-morandi-text mb-3">
              📝 回報確認
            </h4>
            <p className="text-lg text-[#8FA6AC] font-bold mb-10">
              {showConfirm === "NOW"
                ? "擊殺時間登記為「現在」？"
                : `擊殺時間登記為「${selH}:${selM}:${selS}」？`}
            </p>
            <div className="flex gap-5">
              <button
                onClick={() => setShowConfirm(null)}
                className="flex-1 bg-gray-100 dark:bg-zinc-800 py-4 rounded-2xl font-black text-xl dark:text-white transition-colors"
              >
                取消
              </button>
              <button
                onClick={() => {
                  if (showConfirm === "NOW") {
                    onUpdate(channel.id, Date.now());
                  } else {
                    const now = Date.now();
                    const twParts = new Intl.DateTimeFormat("en", {
                      timeZone: "Asia/Taipei",
                      year: "numeric",
                      month: "2-digit",
                      day: "2-digit",
                    }).formatToParts(new Date(now));
                    const y = twParts.find((p) => p.type === "year")!.value;
                    const mo = twParts.find((p) => p.type === "month")!.value;
                    const dy = twParts.find((p) => p.type === "day")!.value;
                    const twStr = `${y}-${mo}-${dy}T${selH.padStart(2, "0")}:${selM.padStart(2, "0")}:${selS.padStart(2, "0")}+08:00`;
                    let ts = new Date(twStr).getTime();
                    if (ts > now) ts -= 24 * 60 * 60 * 1000;
                    onUpdate(channel.id, ts);
                  }
                  setShowConfirm(null);
                }}
                className="flex-1 bg-[#8FA6AC] hover:bg-[#7D949A] text-white py-4 rounded-2xl font-black text-xl shadow-xl transition-all active:scale-95"
              >
                核准 ✨
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChannelCard;
