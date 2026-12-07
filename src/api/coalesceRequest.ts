
type Entry<T> = {
  inFlight: Promise<T> | null;
  value?: T;
  settledAt?: number;
};

const entries = new Map<string, Entry<unknown>>();

export type CoalesceOptions = {
  ttlMs?: number;
};

const DEFAULT_TTL_MS = 5_000;

export async function coalesceRequest<T>(
  key: string,
  run: () => Promise<T>,
  options?: CoalesceOptions,
): Promise<T> {
  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const entry = (entries.get(key) as Entry<T> | undefined) ?? { inFlight: null };

  if (entry.inFlight) return entry.inFlight;

  if (
    entry.settledAt != null &&
    entry.value !== undefined &&
    Date.now() - entry.settledAt < ttlMs
  ) {
    return entry.value;
  }

  const promise = run()
    .then((value) => {
      entries.set(key, { inFlight: null, value, settledAt: Date.now() });
      return value;
    })
    .catch((error) => {
      entries.delete(key);
      throw error;
    });

  entry.inFlight = promise;
  entries.set(key, entry as Entry<unknown>);
  return promise;
}

export function invalidateCoalesced(keyPrefix: string) {
  for (const key of Array.from(entries.keys())) {
    if (key === keyPrefix || key.startsWith(`${keyPrefix}:`)) {
      entries.delete(key);
    }
  }
}

export function clearCoalescedRequests() {
  entries.clear();
}
