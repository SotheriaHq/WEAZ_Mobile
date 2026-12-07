import * as SecureStore from 'expo-secure-store';

import {
  verifyEmailTokenOnce,
  type EmailVerificationOutcome,
} from '@/src/auth/emailVerificationLink';

const PENDING_KEY = 'wiez.auth.pending-email-verification.v1';

const PENDING_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

type PendingVerification = { token: string; at: number };

let inFlightDrain: Promise<EmailVerificationOutcome | null> | null = null;

async function readPending(): Promise<PendingVerification | null> {
  try {
    const raw = await SecureStore.getItemAsync(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingVerification>;
    const token = String(parsed.token ?? '').trim();
    const at = Number(parsed.at ?? 0);
    if (!token || !Number.isFinite(at) || at <= 0) return null;
    if (Date.now() - at > PENDING_MAX_AGE_MS) {
      await clearPendingEmailVerification();
      return null;
    }
    return { token, at };
  } catch {
    return null;
  }
}

export async function rememberPendingEmailVerification(
  rawToken: string | null | undefined,
): Promise<void> {
  const token = String(rawToken ?? '').trim();
  if (!token) return;
  try {
    await SecureStore.setItemAsync(PENDING_KEY, JSON.stringify({ token, at: Date.now() }));
  } catch {
    // Losing the record costs the retry, never the first attempt.
  }
}

export async function clearPendingEmailVerification(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(PENDING_KEY);
  } catch {
    // Nothing to do; a stale record is retried and then discarded on its answer.
  }
}

async function clearIfStillPending(token: string): Promise<void> {
  const pending = await readPending();
  if (pending && pending.token !== token) return;
  await clearPendingEmailVerification();
}

export async function spendEmailVerificationToken(
  rawToken: string | null | undefined,
): Promise<EmailVerificationOutcome | null> {
  const token = String(rawToken ?? '').trim();
  if (!token) return null;

  await rememberPendingEmailVerification(token);
  const outcome = await verifyEmailTokenOnce(token);
  if (outcome.status === 'verified' || !outcome.retryable) {
    await clearIfStillPending(token);
  }
  return outcome;
}

export function drainPendingEmailVerification(): Promise<EmailVerificationOutcome | null> {
  if (inFlightDrain) return inFlightDrain;

  const drain = (async () => {
    const pending = await readPending();
    if (!pending) return null;
    return spendEmailVerificationToken(pending.token);
  })().finally(() => {
    inFlightDrain = null;
  });

  inFlightDrain = drain;
  return drain;
}
