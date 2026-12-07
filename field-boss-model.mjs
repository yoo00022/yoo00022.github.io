export const FIELD_HELPER_FRESH_MS = 120000;
export function helperFieldVoice(language, location) {
  return language === 'jp'
    ? { asset: 'boss-ja', lang: 'ja-JP', text: `出現場所、${location}` }
    : { asset: 'boss-zh', lang: 'zh-TW', text: `出現地點，${location}` };
}
export function helperFieldForecast(at) {
  return { start: at + 85 * 60000, end: at + 95 * 60000 };
}
export function formatHelperFieldForecast(at) {
  const { start, end } = helperFieldForecast(at);
  const clock = new Intl.DateTimeFormat('zh-TW', { timeZone:'Asia/Taipei', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
  return `${clock.format(start)} ～ ${clock.format(end)}`;
}
export function parseHelperFieldRow(row) {
  const id = Number(row?.id);
  const text = String(row?.time || '').trim();
  const location = String(row?.location || '').trim();
  if (!Number.isSafeInteger(id) || id <= 0 || !location || location.length > 80) return null;
  // The helper's text clock has no zone: interpret it explicitly as Taiwan time.
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(text)) return null;
  const at = Date.parse(text.replace(' ', 'T') + '+08:00');
  return Number.isFinite(at) ? { id, at, location } : null;
}
export function helperFieldUpdate(previousId, rows, now) {
  const valid = rows.map(parseHelperFieldRow).filter(Boolean).sort((a, b) => a.id - b.id);
  const last = valid.at(-1) || null;
  const nextId = Math.max(previousId || 0, last?.id || 0);
  // First successful read is a baseline, not a new spawn.
  const events = previousId === null ? [] : valid.filter(row =>
    row.id > previousId && now >= row.at && now - row.at < FIELD_HELPER_FRESH_MS);
  return { nextId, last, events };
}
