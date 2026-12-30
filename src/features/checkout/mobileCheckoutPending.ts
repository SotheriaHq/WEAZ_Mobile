import * as SecureStore from 'expo-secure-store';

export const MOBILE_PENDING_CHECKOUT_STORAGE_KEY =
  'wiez.mobileCheckout.pending.v1';

export const MOBILE_CHECKOUT_INTENT_MAX_AGE_MS = 30 * 60 * 1000;
const MOBILE_PENDING_CHECKOUT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type PendingMobileCheckoutPhase = 'SUBMITTING' | 'SUBMITTED';

export type PendingMobileCheckout = {
  phase: PendingMobileCheckoutPhase;
  reference: string | null;
  gateway: string | null;
  checkoutSessionId?: string | null;
  idempotencyKey: string | null;
  sessionFence?: string | null;
  intentFingerprint?: string | null;
  userId: string | null;
  startedAt: string;
};

const MAX_FIELD_LENGTH = 200;

export class PendingCheckoutStorageError extends Error {
  constructor() {
    super('Pending checkout storage is unavailable.');
    this.name = 'PendingCheckoutStorageError';
  }
}
export class PendingCheckoutIntentChangedError extends PendingCheckoutStorageError {
  constructor(){super();this.name='PendingCheckoutIntentChangedError';}
}

function readString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= MAX_FIELD_LENGTH ? trimmed : null;
}

export function normalizePendingCheckout(
  value: unknown,
  now = Date.now(),
): PendingMobileCheckout | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const source = value as Record<string, unknown>;
  const reference = readString(source.reference);
  const gateway = readString(source.gateway);
  const idempotencyKey = readString(source.idempotencyKey);
  const startedAt = readString(source.startedAt);
  const startedAtMs = startedAt ? Date.parse(startedAt) : Number.NaN;
  if (!startedAt || !Number.isFinite(startedAtMs)) return null;
  if (now - startedAtMs > MOBILE_PENDING_CHECKOUT_MAX_AGE_MS) return null;
  const phase: PendingMobileCheckoutPhase =
    source.phase === 'SUBMITTING' && !reference ? 'SUBMITTING' : 'SUBMITTED';
  if (phase === 'SUBMITTED' && (!reference || !gateway)) return null;
  if (phase === 'SUBMITTING' && !idempotencyKey) return null;
  return {
    phase,
    reference,
    gateway,
    checkoutSessionId: readString(source.checkoutSessionId),
    idempotencyKey,
    sessionFence: readString(source.sessionFence),
    intentFingerprint: readString(source.intentFingerprint),
    userId: readString(source.userId),
    startedAt,
  };
}

export function isReusableCheckoutIntent(
  pending: PendingMobileCheckout | null,
  userId: string,
  sessionFence: string,
  intentFingerprint: string,
  now = Date.now(),
): pending is PendingMobileCheckout & { idempotencyKey: string } {
  return Boolean(
    pending &&
      pending.phase === 'SUBMITTING' &&
      pending.idempotencyKey &&
      pending.userId === userId &&
      !!sessionFence && pending.sessionFence === sessionFence &&
      !!intentFingerprint && pending.intentFingerprint === intentFingerprint &&
      now - Date.parse(pending.startedAt) >= 0 && now - Date.parse(pending.startedAt) <= MOBILE_CHECKOUT_INTENT_MAX_AGE_MS,
  );
}


// Single encrypted key remains compatible with existing logout cleanup. A
// versioned envelope logically scopes each record to one exact actor.
type PendingEnvelope = { version: 2; records: PendingMobileCheckout[] };
let storageTail: Promise<unknown> = Promise.resolve();
let storageGeneration = 0;
function serializeStorage<T>(work: () => Promise<T>): Promise<T> {
  const operation = storageTail.then(work);
  storageTail = operation.then(() => undefined, () => undefined);
  return operation;
}
async function readPendingRecords(): Promise<Map<string, PendingMobileCheckout>> {
  let raw: string | null;
  try {
    raw = await SecureStore.getItemAsync(MOBILE_PENDING_CHECKOUT_STORAGE_KEY);
  } catch {
    throw new PendingCheckoutStorageError();
  }
  const records = new Map<string, PendingMobileCheckout>();
  if (!raw) return records;
  try {
    const data = JSON.parse(raw);
    const candidates = data?.version === 2 && Array.isArray(data.records) ? data.records : [data];
    for (const candidate of candidates) {
      const pending = normalizePendingCheckout(candidate);
      if (pending?.userId) records.set(pending.userId, pending);
    }
  } catch {
    // An unreadable record is never returned or treated as another actor.
  }
  return records;
}
async function writePendingRecords(records: Map<string, PendingMobileCheckout>) {
  try {
    if (!records.size) await SecureStore.deleteItemAsync(MOBILE_PENDING_CHECKOUT_STORAGE_KEY);
    else {
      const envelope: PendingEnvelope = { version: 2, records: [...records.values()] };
      await SecureStore.setItemAsync(MOBILE_PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify(envelope));
    }
  } catch { throw new PendingCheckoutStorageError(); }
}

export async function savePendingMobileCheckout(
  checkout: PendingMobileCheckout,
  stillCurrent: () => boolean = () => true,
) {
  const owner = readString(checkout.userId);
  const normalized = normalizePendingCheckout(checkout);
  if (!owner || !normalized || normalized.userId !== owner || !normalized.sessionFence || !normalized.intentFingerprint) throw new PendingCheckoutStorageError();
  const generation = storageGeneration;
  await serializeStorage(async () => {
    if (generation !== storageGeneration || !stillCurrent()) throw new PendingCheckoutStorageError();
    const records = await readPendingRecords();
    if (generation !== storageGeneration || !stillCurrent()) throw new PendingCheckoutStorageError();
    const prior=records.get(owner);
    if(normalized.phase==='SUBMITTING') {
      if(prior && (prior.phase!=='SUBMITTING' || prior.idempotencyKey!==normalized.idempotencyKey || prior.sessionFence!==normalized.sessionFence || prior.intentFingerprint!==normalized.intentFingerprint))
        throw new PendingCheckoutIntentChangedError();
    } else {
      if(!prior||!normalized.idempotencyKey||prior.idempotencyKey!==normalized.idempotencyKey||prior.sessionFence!==normalized.sessionFence||prior.intentFingerprint!==normalized.intentFingerprint||
          (prior.phase==='SUBMITTED'&&(prior.reference!==normalized.reference||prior.gateway!==normalized.gateway||prior.checkoutSessionId!==normalized.checkoutSessionId)))
        throw new PendingCheckoutIntentChangedError();
    }
    records.set(owner, normalized);
    await writePendingRecords(records);
    if (generation !== storageGeneration || !stillCurrent()) throw new PendingCheckoutStorageError();
  });
}

export async function loadPendingMobileCheckout(userId?: string | null) {
  const owner = readString(userId);
  if (!owner) return null;
  const generation = storageGeneration;
  return serializeStorage(async () => {
    if (generation !== storageGeneration) return null;
    const pending = (await readPendingRecords()).get(owner);
    if (!pending || !pending.userId || pending.userId !== owner || generation !== storageGeneration) return null;
    return pending;
  });
}

export async function clearPendingMobileCheckout(
  userId: string | null | undefined,
  expected: { idempotencyKey?: string | null; reference?: string | null },
): Promise<boolean> {
  const owner = readString(userId);
  const key = readString(expected?.idempotencyKey);
  const reference = readString(expected?.reference);
  if (!owner || (!key && !reference)) return false;
  const generation = storageGeneration;
  return serializeStorage(async () => {
    if (generation !== storageGeneration) return false;
    const records = await readPendingRecords();
    if (generation !== storageGeneration) return false;
    const pending = records.get(owner);
    if (!pending || pending.userId !== owner ||
        (key && pending.idempotencyKey !== key) ||
        (key && !reference && pending.phase === 'SUBMITTED') ||
        (reference && pending.reference !== reference)) return false;
    records.delete(owner);
    await writePendingRecords(records);
    return generation === storageGeneration;
  }).catch(() => false);
}

/** Existing sign-out clears all pending checkout data on this device. */
export async function clearAllPendingMobileCheckouts() {
  storageGeneration += 1;
  await serializeStorage(() => SecureStore.deleteItemAsync(MOBILE_PENDING_CHECKOUT_STORAGE_KEY).catch(() => undefined));
}
