import React, { useMemo } from "react";
import { BossChannel, KillRecord } from "../types";
import {
  X,
  Calendar,
  BarChart3,
  ChevronRight,
  ChevronLeft,
  Zap,
} from "lucide-react";

interface Props {
  channels: BossChannel[];
  onClose: () => void;
}

interface GroupedData {
  cycleStart: Date;
  cycleEnd: Date;
  killsByChannel: Record<number, KillRecord[]>;
}

/**
 * 獲取台灣時間（Asia/Taipei）的 Date 物件。
 * 透過 Intl.DateTimeFormat 提取組件並重建，確保不論瀏覽器本地時區為何，
 * 該 Date 物件的 getHours/getDay 等方法皆回傳台灣當地的數值。
 */
const toTW = (ts: number): Date => {
  // 增加安全檢查，防止無效時間戳導致崩潰
  if (!ts || isNaN(ts)) {
    return new Date();
  }
  const date = new Date(ts);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const p: Record<string, string> = {};
  parts.forEach((part) => (p[part.type] = part.value));

  return new Date(
    parseInt(p.year),
    parseInt(p.month) - 1,
    parseInt(p.day),
    parseInt(p.hour),
    parseInt(p.minute),
    parseInt(p.second),
  );
};

const HistoryStats: React.FC<Props> = ({ channels, onClose }) => {
  const [selectedCycleIndex, setSelectedCycleIndex] = React.useState(0);

  const getCycleStart = (date: Date) => {
    const tw = toTW(date.getTime());
    tw.setHours(11, 0, 0, 0);
    const day = tw.getDay();
    const hourTW = tw.getHours();
    // 周三 (3) 11:00 台灣時間為周期起點
    const diff = day < 3 || (day === 3 && hourTW < 11) ? day + 4 : day - 3;
    tw.setDate(tw.getDate() - diff);
    return tw;
  };

  const stats = useMemo(() => {
    const groups: Record<string, GroupedData> = {};

    // 1. 修正迭代邏輯：只進行一次過濾與遍歷
    channels.filter(Boolean).forEach((ch) => {
      (ch.history || []).forEach((record) => {
        if (!record || !record.time) return; // 確保紀錄有效
        const start = getCycleStart(new Date(record.time));
        const key = `${start.getFullYear()}-${start.getMonth() + 1}-${start.getDate()}`;

        if (!groups[key]) {
          const end = new Date(start);
          end.setDate(end.getDate() + 7);
          groups[key] = {
            cycleStart: start,
            cycleEnd: end,
            killsByChannel: {},
          };
        }

        if (!groups[key].killsByChannel[ch.id]) {
          groups[key].killsByChannel[ch.id] = [];
        }
        groups[key].killsByChannel[ch.id].push(record);
      });
    });

    return Object.values(groups).sort(
      (a, b) => b.cycleStart.getTime() - a.cycleStart.getTime(),
    );
  }, [channels]);

  const formatDate = (d: Date) => {
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, "0")}:00`;
  };

  const currentGroup = stats[selectedCycleIndex];

  return (
    <div className="fixed inset-0 z-[150] bg-morandi-bg dark:bg-zinc-950 overflow-y-auto animate-in fade-in duration-300">
      <div className="max-w-[1600px] 2xl:max-w-[1800px] mx-auto p-4 md:p-8 lg:p-10">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 md:gap-6 mb-8 md:mb-10">
          <div className="flex items-center gap-3 md:gap-4">
            <div className="p-3 md:p-4 bg-[#8FA6AC] rounded-2xl text-white shadow-lg">
              <BarChart3 className="w-7 h-7 md:w-8 md:h-8" />
            </div>
            <div>
              <h2 className="text-2xl md:text-3xl font-black text-morandi-text">
                歷史數據統計
              </h2>
              <p className="text-[#8FA6AC] font-bold">每週三 11:00 循環更新</p>
            </div>
          </div>

          <div className="flex items-center gap-4 w-full md:w-auto">
            {stats.length > 0 && (
              <div className="flex-1 md:flex-none relative">
                <select
                  value={selectedCycleIndex}
                  onChange={(e) =>
                    setSelectedCycleIndex(parseInt(e.target.value))
                  }
                  className="w-full md:w-auto bg-white dark:bg-zinc-900 border-2 border-[#8FA6AC]/20 rounded-2xl px-5 py-3 md:px-6 md:py-4 font-black text-morandi-text outline-none focus:border-[#8FA6AC] transition-all appearance-none pr-12 shadow-md"
                >
                  {stats.map((group, idx) => (
                    <option key={idx} value={idx}>
                      {formatDate(group.cycleStart)} ~{" "}
                      {formatDate(group.cycleEnd)}
                    </option>
                  ))}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-[#8FA6AC]">
                  <ChevronRight className="w-5 h-5 md:w-6 md:h-6 rotate-90" />
                </div>
              </div>
            )}
            <button
              onClick={onClose}
              className="p-3 md:p-4 bg-white dark:bg-zinc-900 rounded-2xl border-2 border-gray-100 dark:border-zinc-800 text-gray-400 hover:text-red-500 transition-all shadow-md active:scale-95"
            >
              <X className="w-6 h-6 md:w-8 md:h-8" />
            </button>
          </div>
        </header>

        {stats.length === 0 ? (
          <div className="text-center py-28 md:py-40">
            <Calendar className="w-16 h-16 md:w-20 md:h-20 text-gray-200 mx-auto mb-6" />
            <p className="text-xl md:text-2xl font-black text-gray-300 italic">
              目前尚無足夠的歷史資料
            </p>
          </div>
        ) : (
          <div className="space-y-8 md:space-y-12">
            {currentGroup && (
              <section className="morandi-panel p-5 md:p-8 rounded-[2.5rem] border-t-8 border-[#8FA6AC] shadow-xl dark:bg-zinc-900">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 md:mb-8 border-b-2 border-gray-50 dark:border-zinc-800 pb-5 md:pb-6">
                  <div className="flex items-center gap-3">
                    <Calendar className="w-5 h-5 md:w-6 md:h-6 text-[#8FA6AC]" />
                    <h3 className="text-lg md:text-xl font-black text-morandi-text">
                      週期：{formatDate(currentGroup.cycleStart)} ~{" "}
                      {formatDate(currentGroup.cycleEnd)}
                    </h3>
                  </div>
                </div>

                <div className="space-y-8 md:space-y-12">
                  {channels
                    .filter(
                      (ch) =>
                        ch &&
                        (currentGroup.killsByChannel[ch.id] || []).length > 0,
                    )
                    .map((ch) => {
                      const channelKillsInCycle =
                        currentGroup.killsByChannel[ch.id] || [];

                      // 依星期幾分組擊殺記錄（0=日，1=一，6=六）
                      const killsByDay: Record<number, KillRecord[]> = {
                        1: [],
                        2: [],
                        3: [],
                        4: [],
                        5: [],
                        6: [],
                        0: [],
                      };

                      channelKillsInCycle.forEach((k) => {
                        const day = toTW(k.time).getDay();
                        killsByDay[day].push(k);
                      });

                      const days = [
                        { label: "星期一", id: 1 },
                        { label: "星期二", id: 2 },
                        { label: "星期三", id: 3 },
                        { label: "星期四", id: 4 },
                        { label: "星期五", id: 5 },
                        { label: "星期六", id: 6 },
                        { label: "星期天", id: 0 },
                      ];

                      // 取各天最大擊殺數，用來決定格子行數
                      const maxKills = Math.max(
                        ...Object.values(killsByDay).map((v) => v.length),
                        1,
                      );

                      return (
                        <div
                          key={ch.id}
                          className="overflow-hidden rounded-3xl border-2 border-gray-100 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-900"
                        >
                          <div className="bg-zinc-800 text-white p-3 md:p-4 text-center">
                            <h4 className="text-lg md:text-xl font-black tracking-[0.3em]">
                              {ch.name} 重生時間表
                            </h4>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse min-w-[900px] 2xl:min-w-[1100px]">
                              <thead>
                                <tr className="bg-zinc-700 text-white">
                                  {days.map((d) => (
                                    <th
                                      key={d.id}
                                      className="border border-zinc-600 p-2 md:p-3 text-xs md:text-sm font-black w-[14.28%]"
                                    >
                                      {d.label}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {Array.from({ length: maxKills }).map(
                                  (_, rowIndex) => (
                                    <tr
                                      key={rowIndex}
                                      className="border-b border-gray-100 dark:border-zinc-800"
                                    >
                                      {days.map((d) => {
                                        const kills = killsByDay[d.id].sort(
                                          (a, b) => a.time - b.time,
                                        );
                                        const kill = kills[rowIndex];
                                        return (
                                          <td
                                            key={d.id}
                                            className="border border-gray-100 dark:border-zinc-800 p-2 text-center h-12 md:h-14"
                                          >
                                            {kill ? (
                                              <div className="flex flex-col items-center justify-center gap-0.5">
                                                <span className="text-xs md:text-sm font-mono-bold text-morandi-text leading-none">
                                                  {new Date(
                                                    kill.time,
                                                  ).toLocaleTimeString(
                                                    "zh-TW",
                                                    {
                                                      hour12: false,
                                                      hour: "2-digit",
                                                      minute: "2-digit",
                                                      timeZone: "Asia/Taipei",
                                                    },
                                                  )}
                                                </span>
                                              </div>
                                            ) : null}
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ),
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default HistoryStats;
