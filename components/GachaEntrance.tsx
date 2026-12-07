import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";
export const GACHA_URL =
  new URLSearchParams(window.location.search).get("tools") === "legacy"
    ? "https://bns-neo-liehuo-duanjin.yoo00022.chatgpt.site"
    : new URL("/tools/gacha/index.html", window.location.origin).href;

const CHANNEL = "liehuo-duanjin:v1";
const HINT =
  "點我進入《烈火鍛金》！內有發光神兵、噴火魔王，以及你永遠差一抽就拿到的珍稀獎勵。";

export default function GachaEntrance() {
  const [preloaded, setPreloaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const entrance = useRef<HTMLButtonElement>(null);
  const loadingReturn = useRef<HTMLButtonElement>(null);
  const openRef = useRef(false);
  const origin = new URL(GACHA_URL).origin;

  const notifyFrame = useCallback(
    (visible: boolean) => {
      try {
        frame.current?.contentWindow?.postMessage(
          {
            channel: CHANNEL,
            type: "player-name",
            name: visible ? localStorage.getItem("bns_user_id") || "" : "",
          },
          origin,
        );
      } catch {}
      frame.current?.contentWindow?.postMessage(
        { channel: CHANNEL, type: "visibility", visible },
        origin,
      );
    },
    [origin],
  );
  const close = useCallback(() => {
    openRef.current = false;
    notifyFrame(false);
    setOpen(false);
  }, [notifyFrame]);
  const warmup = useCallback(() => setPreloaded(true), []);

  useEffect(() => {
    // One idle preload after login. Hover/focus/click may warm the same frame earlier.
    const idleWindow = window as Window & {
      requestIdleCallback?: (
        callback: () => void,
        options: { timeout: number },
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idleWindow.requestIdleCallback && idleWindow.cancelIdleCallback) {
      const id = idleWindow.requestIdleCallback(warmup, { timeout: 2500 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(warmup, 900);
    return () => window.clearTimeout(id);
  }, [warmup]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (
        event.origin !== origin ||
        event.source !== frame.current?.contentWindow
      )
        return;
      const data = event.data;
      if (!data || typeof data !== "object" || data.channel !== CHANNEL) return;
      if (data.type === "ready") {
        setReady(true);
        setFailed(false);
        notifyFrame(openRef.current);
      } else if (data.type === "return") close();
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [origin, notifyFrame, close]);

  useEffect(() => {
    notifyFrame(open);
  }, [open, preloaded, notifyFrame]);

  useEffect(() => {
    if (!preloaded || ready) return;
    const id = window.setTimeout(() => setFailed(true), 15000);
    return () => window.clearTimeout(id);
  }, [preloaded, ready, reload]);

  useEffect(() => {
    if (!open) return;
    // Leave all timers mounted, but keep keyboard focus out of the covered timer UI.
    const timerRoot = document.getElementById("root");
    const wasInert = timerRoot?.inert ?? false;
    if (timerRoot) timerRoot.inert = true;
    return () => {
      if (timerRoot) timerRoot.inert = wasInert;
      if (!wasInert) entrance.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // The entrance is now covered and inert; move keyboard focus into the active view.
    if (ready) frame.current?.focus();
    else loadingReturn.current?.focus();
  }, [open, ready]);

  return (
    <>
      <style>{`
      .liehuo-entrance { display: flex; align-items: center; justify-content: center; flex: 0 1 240px; width: 240px; max-width: 100%; min-width: 0; min-height: 60px; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
      .liehuo-entrance img { display: block; flex: 0 1 240px; width: 240px; max-width: 100%; min-width: 0; height: auto; aspect-ratio: 3 / 1; object-fit: contain; }
      .liehuo-entrance:hover { opacity: .92; }
      .liehuo-entrance:focus-visible { outline: 3px solid #627f87; outline-offset: 4px; }
      @media (min-width: 1280px) and (max-width: 1535px) {
        .liehuo-entrance { flex-basis: 192px; width: 192px; }
        .liehuo-entrance img { flex: none; width: 100%; }
      }
      @media (max-width: 1279px) { .liehuo-entrance { flex: 0 0 auto; } }
    `}</style>
      <button
        ref={entrance}
        type="button"
        className="liehuo-entrance"
        title={HINT}
        aria-label="進入烈火鍛金抽卡模擬器"
        aria-expanded={open}
        aria-controls="liehuo-workspace"
        onMouseEnter={warmup}
        onFocus={warmup}
        onClick={() => {
          warmup();
          openRef.current = true;
          setOpen(true);
        }}
      >
        <img
          src="/tools/shared/game/liehuo-duanjin-banner.gif"
          alt=""
          width="600"
          height="200"
          decoding="async"
        />
      </button>
      {preloaded &&
        createPortal(
          <section
            id="liehuo-workspace"
            aria-label="烈火鍛金"
            aria-hidden={!open}
            style={{ display: open ? "flex" : "none" }}
            className="fixed inset-0 z-[120] flex-col bg-[#1b242c]"
          >
            {!ready && (
              <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#52616a] bg-[#1b242c] px-4 text-[#edf0eb]">
                <span className="text-sm font-bold">
                  {failed ? "暫時無法載入烈火鍛金" : "正在載入烈火鍛金…"}
                </span>
                <div className="flex items-center gap-3">
                  {failed && (
                    <button
                      type="button"
                      onClick={() => {
                        setFailed(false);
                        setReload((value) => value + 1);
                      }}
                      className="flex items-center gap-1.5 text-sm font-bold"
                    >
                      <RefreshCw className="size-4" /> 重試
                    </button>
                  )}
                  <button
                    ref={loadingReturn}
                    type="button"
                    onClick={close}
                    className="flex h-9 items-center gap-1.5 rounded border border-[#657984] px-3 text-sm font-bold"
                  >
                    <ArrowLeft className="size-4" /> 回帝王木
                  </button>
                </div>
              </header>
            )}
            <iframe
              key={reload}
              ref={frame}
              src={GACHA_URL}
              title="烈火鍛金｜劍靈 NEO 抽卡模擬器"
              className="min-h-0 w-full flex-1 border-0 bg-[#1b242c]"
              tabIndex={open ? 0 : -1}
              loading="eager"
              referrerPolicy="strict-origin-when-cross-origin"
              onLoad={() => notifyFrame(openRef.current)}
            />
          </section>,
          document.body,
        )}
    </>
  );
}
