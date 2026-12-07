import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHelperFieldRow, helperFieldUpdate, helperFieldForecast, formatHelperFieldForecast, helperFieldVoice } from './field-boss-model.mjs';
const row = (id, time = '2026-10-07 19:30:00', location = '力王山脈') => ({ id, time, location });
const now = Date.parse('2026-10-07T19:30:30+08:00');
test('boss and location use exactly the selected language', () => {
  assert.deepEqual(helperFieldVoice('tw','力王山脈'), { asset:'boss-zh',lang:'zh-TW',text:'出現地點，力王山脈' });
  assert.deepEqual(helperFieldVoice('jp','力王山脈'), { asset:'boss-ja',lang:'ja-JP',text:'出現場所、力王山脈' });
});
test('forecast adds 85–95 minutes to helper time, not client clock', () => {
  const at = Date.parse('2026-10-07T20:39:02+08:00');
  assert.deepEqual(helperFieldForecast(at), { start:Date.parse('2026-10-07T22:04:02+08:00'), end:Date.parse('2026-10-07T22:14:02+08:00') });
  assert.equal(formatHelperFieldForecast(at), '22:04 ～ 22:14');
});
test('forecast omits dates and seconds even across midnight', () => {
  const label = formatHelperFieldForecast(Date.parse('2026-10-07T22:30:00+08:00'));
  assert.equal(label, '23:55 ～ 00:05');
  assert.equal(formatHelperFieldForecast(Date.parse('2026-10-07T23:32:02+08:00')), '00:57 ～ 01:07');
});
test('Taiwan clock and location parsed independently of client timezone', () => {
  assert.deepEqual(parseHelperFieldRow(row(119)), { id:119, at:now - 30000, location:'力王山脈' });
  assert.equal(parseHelperFieldRow(row(119, 'invalid')), null);
  assert.equal(parseHelperFieldRow(row(119, undefined, '')), null);
});
test('baseline and unchanged data never announce', () => {
  assert.equal(helperFieldUpdate(null, [row(119)], now).events.length, 0);
  assert.equal(helperFieldUpdate(119, [row(119)], now).events.length, 0);
});
test('new rows announce once in id order with exact location', () => {
  const result = helperFieldUpdate(119, [row(121, undefined, '武神荒野'), row(120)], now);
  assert.deepEqual(result.events.map(x => [x.id, x.location]), [[120,'力王山脈'],[121,'武神荒野']]);
  assert.equal(helperFieldUpdate(result.nextId, [row(121),row(120)], now).events.length, 0);
});
test('stale, future and rollback responses never announce', () => {
  assert.equal(helperFieldUpdate(119, [row(120, '2026-10-06 19:30:00'),row(121,'2026-10-07 20:00:00')], now).events.length, 0);
  assert.equal(helperFieldUpdate(119, [row(118)], now).nextId, 119);
});
