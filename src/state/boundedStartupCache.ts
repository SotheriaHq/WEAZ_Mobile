type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>; removeItem(key: string): Promise<void> };
type Entry = { key: string; savedAt: number; value: unknown };
type Envelope = { version: 1; entries: Entry[] };
export const STARTUP_CACHE_MAX_AGE = 24 * 60 * 60_000;
// Conservative UTF-8 bound, including non-ASCII labels; no Node Buffer in RN.
export const startupCacheBytes = (text: string) => text.length * 3;
export const isStartupCacheFresh = (savedAt: number, now = Date.now()) => Number.isFinite(savedAt) && savedAt <= now && now - savedAt < STARTUP_CACHE_MAX_AGE;
export function createBoundedStartupCache(storage: Storage, diskKey: string, { maxEntries, maxBytes, maxEntryBytes }: { maxEntries: number; maxBytes: number; maxEntryBytes: number }) {
  let epoch = 0;
  let tail: Promise<unknown> = Promise.resolve();
  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    const next = tail.then(work, work);
    tail = next.catch(() => undefined);
    return next;
  }
  const encode = (entries: Entry[]) => JSON.stringify({ version: 1, entries } satisfies Envelope);
  function sanitize(entries: Entry[], now = Date.now()): Entry[] {
    const next: Entry[] = [];
    const seen = new Set<string>();
    for (const entry of entries.sort((a, b) => b.savedAt - a.savedAt)) {
      if (!entry || typeof entry.key !== 'string' || seen.has(entry.key) || !isStartupCacheFresh(entry.savedAt, now)) continue;
      if (next.length >= maxEntries || startupCacheBytes(JSON.stringify(entry)) > maxEntryBytes) continue;
      if (startupCacheBytes(encode([...next, entry])) > maxBytes) continue;
      seen.add(entry.key); next.push(entry);
    }
    return next;
  }
  async function load(): Promise<Entry[]> {
    const raw = await storage.getItem(diskKey);
    if (!raw) return [];
    if (startupCacheBytes(raw) > maxBytes) { await storage.removeItem(diskKey); return []; }
    try {
      const parsed = JSON.parse(raw) as Envelope;
      if (parsed.version !== 1 || !Array.isArray(parsed.entries)) throw new Error('Invalid cache schema');
      const entries = sanitize(parsed.entries.filter(entry => entry && typeof entry === 'object'));
      if (entries.length !== parsed.entries.length) await storage.setItem(diskKey, encode(entries));
      return entries;
    } catch { await storage.removeItem(diskKey); return []; }
  }
  return {
    read<T>(key: string): Promise<T | null> { const started = epoch; return enqueue(async () => {
      if (started !== epoch) return null;
      const entries = await load();
      return started === epoch ? (entries.find(entry => entry.key === key)?.value as T ?? null) : null;
    }).catch(() => null); },
    save(key: string, value: unknown, savedAt = Date.now()): Promise<void> { const started = epoch; return enqueue(async () => {
      if (started !== epoch || !isStartupCacheFresh(savedAt)) return;
      const entries = await load();
      if (started !== epoch) return;
      await storage.setItem(diskKey, encode(sanitize([{ key, value, savedAt }, ...entries.filter(entry => entry.key !== key)])));
    }).catch(() => undefined); },
    remove(key: string): Promise<void> { const started = epoch; return enqueue(async () => {
      if (started !== epoch) return;
      const entries = await load();
      if (started === epoch) await storage.setItem(diskKey, encode(entries.filter(entry => entry.key !== key)));
    }).catch(() => undefined); },
    clear(): Promise<void> { epoch += 1; return enqueue(() => storage.removeItem(diskKey)).catch(() => undefined); },
  };
}
