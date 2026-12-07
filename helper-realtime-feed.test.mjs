import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startRealtimeFeed } from './helper-realtime-feed.mjs';
function harness(refreshOverride) {
  let time = 0, tick, reads = 0, removed = 0, status;
  const callbacks = {}, listeners = {}, states = [], rows = [];
  const channel = { on(type, filter, cb) { callbacks[type] = cb; return this; }, subscribe(cb) { status = cb; return this; } };
  const client = { channel: () => channel, removeChannel: () => { removed++; } };
  const target = { addEventListener:(k, cb) => { listeners[k] = cb; }, removeEventListener:k => { delete listeners[k]; }, visibilityState:'visible' };
  const stop = startRealtimeFeed({ client,table:'field_boss_log',onRow:r => rows.push(r),onState:s => states.push(s),
    refresh:async() => { reads++; await refreshOverride?.(); }, now:() => time,
    every:cb => { tick = cb; return 1; }, cancel:() => { tick = () => {}; },target,documentTarget:target });
  return { callbacks, rows, states, listeners, stop, status:s => status(s),
    step:async ms => { time += ms; tick(); await Promise.resolve(); await Promise.resolve(); },
    reads:() => reads, removed:() => removed };
}
test('initial read plus realtime handshake does not duplicate GET', async () => {
  const h=harness(); h.status('SUBSCRIBED'); h.callbacks.system({status:'ok',extension:'postgres_changes'});
  await h.step(5000); assert.equal(h.reads(),1); assert.equal(h.states.at(-1),'realtime'); h.stop();
});
test('healthy realtime reads only every two minutes', async () => {
  const h=harness(); h.callbacks.system({status:'ok',extension:'postgres_changes'});
  await h.step(5000); await h.step(114000); assert.equal(h.reads(),1);
  await h.step(1000); assert.equal(h.reads(),2); h.stop();
});
test('unhealthy realtime keeps a 15-second recovery fallback', async () => {
  const h=harness(); await h.step(5000); assert.equal(h.reads(),1);
  await h.step(10000); assert.equal(h.reads(),2); h.stop();
});
test('unsubscribe/error revokes readiness and falls back', async () => {
  const h=harness(); h.callbacks.system({status:'ok',extension:'postgres_changes'});
  await h.step(5000); h.status('CHANNEL_ERROR'); await h.step(10000);
  assert.equal(h.states.at(-1),'fallback'); assert.equal(h.reads(),2); h.stop();
});
test('event rows are delivered directly without an extra REST query', async () => {
  const h=harness(); await h.step(5000);
  h.callbacks.postgres_changes({eventType:'INSERT',new:{id:2}});
  h.callbacks.postgres_changes({eventType:'DELETE',old:{id:1}});
  assert.deepEqual(h.rows,[{id:2}]); assert.equal(h.reads(),1); h.stop();
});
test('reconnect and foreground resume catch up, burst callbacks are coalesced', async () => {
  const h=harness(); await h.step(5000); h.listeners.online(); h.listeners.visibilitychange(); h.status('SUBSCRIBED');
  assert.equal(h.reads(),2); h.stop();
});
test('stop removes listeners/channel and ignores late messages', async () => {
  const h=harness(); await h.step(5000); h.stop(); h.callbacks.postgres_changes({eventType:'INSERT',new:{id:2}});
  h.callbacks.system({status:'ok',extension:'postgres_changes'}); await h.step(120000);
  assert.equal(h.reads(),1); assert.equal(h.removed(),1); assert.deepEqual(h.rows,[]); assert.deepEqual(h.listeners,{});
});
test('slow requests never overlap and failures still retry', async () => {
  let release; const h=harness(() => new Promise(resolve => { release=resolve; }));
  await h.step(15000); await h.step(15000); assert.equal(h.reads(),1);
  release(); await Promise.resolve(); await Promise.resolve(); await h.step(15000); assert.equal(h.reads(),2); h.stop(); release();
});
