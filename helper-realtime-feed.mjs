// REST is used only for the initial snapshot, reconnection and bounded retries
// of a failed snapshot. A healthy subscription never polls either table.
export function startRealtimeFeed({ client, table, filter, onRow, refresh,
  onState = () => {}, later = setTimeout, cancel = clearTimeout,
  target = globalThis.window }) {
  let stopped = false, ready = false, reading = false, pending = false;
  let attempted = false, failures = 0, retryTimer;
  const buffered = [];
  const clearRetry = () => { if (retryTimer !== undefined) cancel(retryTimer); retryTimer = undefined; };
  const read = async () => {
    if (stopped) return;
    if (reading) { pending = true; return; }
    reading = true; attempted = true; clearRetry();
    let success = false;
    try { success = (await refresh()) !== false; } catch { /* Keep last good data. */ }
    finally {
      reading = false;
      if (!stopped) {
        // Apply changes received during the snapshot after it, in arrival order.
        for (const row of buffered.splice(0)) onRow(row);
        if (success) failures = 0;
        else failures += 1;
        if (pending) { pending = false; void read(); }
        else if (!success && failures <= 3) {
          retryTimer = later(() => { retryTimer = undefined; void read(); }, 30000 * 2 ** (failures - 1));
        }
      }
    }
  };
  const catchUp = () => { failures = 0; void read(); };
  const channel = client.channel(`raja-helper-${table}`)
    .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, payload => {
      if (stopped || payload.eventType === 'DELETE') return;
      if (reading) buffered.push(payload.new);
      else onRow(payload.new);
    })
    .on('system', {}, payload => {
      if (stopped || payload.extension !== 'postgres_changes') return;
      if (payload.status === 'ok') {
        const reconnected = !ready;
        ready = true; onState('realtime');
        if (reconnected) catchUp();
      } else { ready = false; onState('reconnecting'); }
    })
    .subscribe(status => {
      if (stopped) return;
      // Channel join alone does not prove the PostgreSQL subscription is live.
      if (status !== 'SUBSCRIBED') { ready = false; onState('reconnecting'); }
    });
  // If PostgreSQL isn't ready, still display one initial snapshot. Do not poll.
  const bootstrap = later(() => { if (!attempted) catchUp(); }, 8000);
  const online = () => { if (!stopped) catchUp(); };
  target?.addEventListener('online', online);
  return () => {
    stopped = true; cancel(bootstrap); clearRetry(); buffered.length = 0;
    target?.removeEventListener('online', online);
    void client.removeChannel(channel);
  };
}
