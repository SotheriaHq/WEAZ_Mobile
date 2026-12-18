type Proof = { proof: string; expiresAt: number; baseUrl: string };
type Active = Proof & { identity: string };
type Pending = Proof & { nextAttemptAt: number; attempts: number };
type Journal = { active: Active | null; pending: Pending[] };

const MAX_PENDING = 4;
const MAX_PROOF_LENGTH = 1024;
const MAX_AGE_MS = 24 * 60 * 60_000;
const BASE_RETRY_MS = 2_000;
const MAX_RETRY_MS = 15 * 60_000;

type Options = {
  baseUrl: string;
  now: () => number;
  load: () => Promise<string | null>;
  save: (value: string) => Promise<void>;
  redeem: (url: string, proof: string) => Promise<number>;
};

export function createDeferredLogoutQueue(options: Options) {
  let baseUrl = '';
  try {
    const url = new URL(options.baseUrl);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) {
      baseUrl = url.href.replace(/\/+$/, '');
    }
  } catch {}
  let journal: Journal = { active: null, pending: [] };
  let read = false;
  let activeTouched = false;
  let serial: Promise<unknown> = Promise.resolve();
  let draining: Promise<number | null> | null = null;
  const run = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = serial.then(operation, operation);
    serial = result.catch(() => undefined);
    return result;
  };
  const hasTime = (value: Proof | null | undefined): value is Proof =>
    Boolean(value && typeof value.proof === 'string' && value.proof.length > 0 &&
      value.proof.length <= MAX_PROOF_LENGTH && Number.isFinite(value.expiresAt) &&
      value.expiresAt > options.now() && value.expiresAt <= options.now() + MAX_AGE_MS + 5 * 60_000 &&
      baseUrl && value.baseUrl === baseUrl);
  const bounded = (records: Pending[]) =>
    [...new Map(records.filter(hasTime).filter((p) =>
      Number.isFinite(p.nextAttemptAt) && Number.isSafeInteger(p.attempts) && p.attempts >= 0,
    ).map((p) => [p.proof, p])).values()].slice(-MAX_PENDING);

  async function ensureLoaded() {
    if (read || !baseUrl) return;
    let raw: string | null;
    try {
      raw = await options.load();
    } catch {
      // Keep only process-local state until durable storage can be read safely.
      return;
    }
    read = true;
    if (!raw) return;
    try {
      const stored = JSON.parse(raw) as Partial<Journal>;
      if (!activeTouched && stored.active && hasTime(stored.active) &&
          typeof stored.active.identity === 'string') journal.active = stored.active;
      if (Array.isArray(stored.pending)) journal.pending = bounded([...stored.pending, ...journal.pending]);
    } catch {
      // Corrupt data is never used as an outbound credential.
    }
  }

  async function saveJournal() {
    if (!read) return false;
    return options.save(JSON.stringify(journal)).then(() => true, () => false);
  }

  function remember(identity: string | null, payload: unknown): Promise<void> {
    return run(async () => {
      if (!baseUrl || !identity) return;
      await ensureLoaded();
      const fields = typeof payload === 'object' && payload ? payload as Record<string, unknown> : {};
      const active = {
        identity,
        proof: typeof fields.logoutRevocationProof === 'string' ? fields.logoutRevocationProof : '',
        expiresAt: typeof fields.logoutRevocationExpiresAt === 'string' ? Date.parse(fields.logoutRevocationExpiresAt) : NaN,
        baseUrl,
      };
      if (hasTime(active)) {
        activeTouched = true;
        journal.active = active;
      } else if (journal.active && (journal.active.identity !== identity || !hasTime(journal.active))) {
        activeTouched = true;
        journal.active = null;
      }
      await saveJournal();
    });
  }

  function stage(identity: string | null): Promise<boolean> {
    return run(async () => {
      if (!baseUrl || !identity) return false;
      await ensureLoaded();
      const active = journal.active;
      if (!active || active.identity !== identity || !hasTime(active)) return false;
      const { proof, expiresAt } = active;
      if (!journal.pending.some((entry) => entry.proof === proof)) {
        journal.pending = bounded([...journal.pending, { proof, expiresAt, baseUrl, nextAttemptAt: options.now(), attempts: 0 }]);
      }
      activeTouched = true;
      journal.active = null;
      return saveJournal();
    });
  }

  function drain(): Promise<number | null> {
    if (draining) return draining;
    const process = async () => {
      const candidate = await run(async () => {
        await ensureLoaded();
        const previous = journal.pending.length;
        journal.pending = bounded(journal.pending);
        const expiredActive = journal.active !== null && !hasTime(journal.active);
        if (expiredActive) journal.active = null;
        if (journal.pending.length !== previous || expiredActive) await saveJournal();
        return journal.pending.find((entry) => entry.nextAttemptAt <= options.now());
      });
      if (candidate && hasTime(candidate)) {
        let code = 0;
        try {
          code = await options.redeem(`${baseUrl}/auth/logout/deferred`, candidate.proof);
        } catch {}
        await run(async () => {
          const current = journal.pending.find((entry) => entry.proof === candidate.proof);
          if (!current) return;
          const retry = !code || code === 429 || code >= 500;
          if (!retry || !hasTime(current)) {
            journal.pending = journal.pending.filter((entry) => entry.proof !== current.proof);
          } else {
            current.attempts++;
            current.nextAttemptAt = Math.min(current.expiresAt,
              options.now() + Math.min(MAX_RETRY_MS, BASE_RETRY_MS * 2 ** Math.min(current.attempts - 1, 9)));
          }
          await saveJournal();
        });
      }
      return run(async () => journal.pending.length
        ? Math.min(...journal.pending.map((entry) => Math.min(entry.nextAttemptAt, entry.expiresAt)))
        : null);
    };
    draining = process().finally(() => { draining = null; });
    return draining;
  }

  return { remember, stage, drain };
}
