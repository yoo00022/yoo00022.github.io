/** Bounded single-flight reads. No credentials, database writes or audio. */
export function createCloudRequestPool() {
  const pending = new Map<string, { promise: Promise<any>; controller: AbortController }>();
  const failures = new Map<string, { until: number; error: unknown }>();
  function run<T>(key: string, read: (signal: AbortSignal) => Promise<T>, timeoutMs = 12000): Promise<T> {
    const existing = pending.get(key);
    if (existing) return existing.promise;
    const failure = failures.get(key);
    if (failure && failure.until > Date.now()) return Promise.reject(failure.error);
    failures.delete(key);
    const controller = new AbortController();
    const signal = controller.signal;
    const promise = new Promise<T>((resolve, reject) => {
      const rejectAbort = () => reject(signal.reason || new Error('CLOUD_CANCELLED'));
      signal.addEventListener('abort', rejectAbort, { once: true });
      const timer = setTimeout(() => controller.abort(new Error('DATA_SYNC_TIMEOUT')), timeoutMs);
      Promise.resolve().then(() => {
        if (signal.aborted) throw signal.reason;
        return read(signal);
      }).then(resolve, reject).finally(() => {
        clearTimeout(timer);
        signal.removeEventListener('abort', rejectAbort);
      });
      // Also clear the deadline immediately when cancelling an uncooperative SDK.
      signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    }).catch((error) => {
      if (pending.get(key)?.controller === controller)
        failures.set(key, { until: Date.now() + 5000, error });
      throw error;
    }).finally(() => {
      if (pending.get(key)?.controller === controller) pending.delete(key);
    });
    pending.set(key, { promise, controller });
    return promise;
  }
  return {
    run,
    cancelAll() {
      const entries = [...pending.values()];
      pending.clear();
      failures.clear();
      entries.forEach(({ controller }) => controller.abort(new Error('CLOUD_CANCELLED')));
    },
  };
}

export async function readHistoryPages(
  read: (from: number, to: number, signal: AbortSignal) => Promise<any>,
  signal: AbortSignal,
  pageSize = 500,
) {
  const rows: any[] = [];
  const ids = new Set<string>();
  for (let from = 0; ; from += pageSize) {
    if (signal.aborted) throw signal.reason;
    const result = await read(from, from + pageSize - 1, signal);
    if (signal.aborted) throw signal.reason;
    if (result.error) throw result.error;
    if (!Array.isArray(result.data)) throw new Error('HISTORY_INVALID_RESPONSE');
    for (const row of result.data) {
      const key = String(row.id);
      if (!ids.has(key)) { ids.add(key); rows.push(row); }
    }
    if (result.data.length < pageSize) return rows;
  }
}
