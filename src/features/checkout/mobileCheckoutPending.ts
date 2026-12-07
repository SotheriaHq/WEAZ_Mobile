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
  userId: string | null;
  startedAt: string;
};

const MAX_FIELD_LENGTH = 200;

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
    userId: readString(source.userId),
    startedAt,
  };
}

export function isReusableCheckoutIntent(
  pending: PendingMobileCheckout | null,
  userId: string,
  now = Date.now(),
): pending is PendingMobileCheckout & { idempotencyKey: string } {
  return Boolean(
    pending &&
      pending.phase === 'SUBMITTING' &&
      pending.idempotencyKey &&
      pending.userId === userId &&
      now - Date.parse(pending.startedAt) <= MOBILE_CHECKOUT_INTENT_MAX_AGE_MS,
  );
}

export async function savePendingMobileCheckout(
  checkout: PendingMobileCheckout,
) {
  await SecureStore.setItemAsync(
    MOBILE_PENDING_CHECKOUT_STORAGE_KEY,
    JSON.stringify(checkout),
  );
}

export async function loadPendingMobileCheckout(userId?: string | null) {
  const raw = await SecureStore.getItemAsync(
    MOBILE_PENDING_CHECKOUT_STORAGE_KEY,
  ).catch(() => null);
  if (!raw) {
    return null;
  }
  let pending: PendingMobileCheckout | null = null;
  try {
    pending = normalizePendingCheckout(JSON.parse(raw));
  } catch {
    pending = null;
  }
  if (!pending || (userId && pending.userId && pending.userId !== userId)) {
    await clearPendingMobileCheckout();
    return null;
  }
  return pending;
}

export async function clearPendingMobileCheckout() {
  await SecureStore.deleteItemAsync(MOBILE_PENDING_CHECKOUT_STORAGE_KEY).catch(
    () => undefined,
  );
}
