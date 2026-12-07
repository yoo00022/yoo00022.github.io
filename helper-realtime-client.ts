import { createClient } from '@supabase/supabase-js';
const clients = new Map<string, ReturnType<typeof createClient>>();
// Boss status and field boss share a single socket; no session or secret key.
export function getHelperRealtimeClient(url: string, key: string, _options?: unknown) {
  const identity = url + '|' + key;
  let client = clients.get(identity);
  if (!client) {
    client = createClient(url, key, { auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false } });
    clients.set(identity, client);
  }
  return client;
}
