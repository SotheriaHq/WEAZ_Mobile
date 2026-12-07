import { exchangeCodeAsync } from "expo-auth-session";
import * as Google from "expo-auth-session/providers/google";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import type { GoogleAuthParams } from "@/src/api/AuthApi";

const GOOGLE_REDIRECT_RECOVERY_STORAGE_KEY =
  "wiez.auth.googleRedirectRecovery.v1";
const GOOGLE_REDIRECT_RECOVERY_MAX_AGE_MS = 10 * 60 * 1000;

export type GoogleAuthContinuation = Pick<
  GoogleAuthParams,
  "intent" | "type" | "brandFullName"
>;

type PendingGoogleAuthRedirect = {
  version: 1;
  createdAt: number;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
  state: string;
  continuation: GoogleAuthContinuation;
};

export type RecoveredGoogleAuthRedirect = {
  idToken: string;
  continuation: GoogleAuthContinuation;
};

export class GoogleRedirectRecoveryError extends Error {
  constructor(
    public readonly reason:
      "missing_code" | "missing_id_token" | "state_mismatch",
  ) {
    super("Google sign-in could not be completed. Please try again.");
    this.name = "GoogleRedirectRecoveryError";
  }
}

let hasLiveGoogleAuthSession = false;

let capturedRedirectUrl: string | null = null;

const REDIRECT_SALVAGE_TIMEOUT_MS = 1500;
const REDIRECT_SALVAGE_POLL_MS = 50;

function isAndroid(): boolean {
  return Platform.OS === "android";
}

function normalizeContinuation(
  input: GoogleAuthContinuation | undefined,
): GoogleAuthContinuation {
  const intent =
    input?.intent === "LOGIN" || input?.intent === "SIGNUP"
      ? input.intent
      : undefined;
  const type =
    input?.type === "BRAND" || input?.type === "REGULAR"
      ? input.type
      : undefined;
  const brandFullName =
    typeof input?.brandFullName === "string" && input.brandFullName.trim()
      ? input.brandFullName.trim()
      : undefined;

  return {
    ...(intent ? { intent } : null),
    ...(type ? { type } : null),
    ...(brandFullName ? { brandFullName } : null),
  };
}

function isPendingGoogleAuthRedirect(
  value: unknown,
): value is PendingGoogleAuthRedirect {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<PendingGoogleAuthRedirect>;
  return (
    candidate.version === 1 &&
    typeof candidate.createdAt === "number" &&
    typeof candidate.clientId === "string" &&
    typeof candidate.redirectUri === "string" &&
    typeof candidate.codeVerifier === "string" &&
    typeof candidate.state === "string" &&
    candidate.continuation !== null &&
    typeof candidate.continuation === "object"
  );
}

const GOOGLE_REDIRECT_PATH = "/oauthredirect";

export function isGoogleAuthRedirectUrl(
  url: string | null | undefined,
): boolean {
  if (!url) return false;
  try {
    return new URL(url).pathname === GOOGLE_REDIRECT_PATH;
  } catch {
    return false;
  }
}

function isMatchingRedirect(url: string, redirectUri: string): boolean {
  try {
    const actual = new URL(url);
    const expected = new URL(redirectUri);
    return (
      actual.protocol === expected.protocol &&
      actual.hostname === expected.hostname &&
      actual.port === expected.port &&
      actual.pathname === expected.pathname
    );
  } catch {
    return false;
  }
}

async function readPendingGoogleAuthRedirect(): Promise<PendingGoogleAuthRedirect | null> {
  if (!isAndroid()) return null;

  const raw = await SecureStore.getItemAsync(
    GOOGLE_REDIRECT_RECOVERY_STORAGE_KEY,
  ).catch(() => null);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      !isPendingGoogleAuthRedirect(parsed) ||
      Date.now() - parsed.createdAt > GOOGLE_REDIRECT_RECOVERY_MAX_AGE_MS
    ) {
      await clearGoogleAuthRedirectRecovery();
      return null;
    }
    return parsed;
  } catch {
    await clearGoogleAuthRedirectRecovery();
    return null;
  }
}

export async function beginGoogleAuthRedirectRecovery(input: {
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
  state: string;
  continuation?: GoogleAuthContinuation;
}): Promise<void> {
  if (!isAndroid()) return;

  const clientId = input.clientId.trim();
  const redirectUri = input.redirectUri.trim();
  const codeVerifier = input.codeVerifier.trim();
  const state = input.state.trim();

  if (!clientId || !redirectUri || !codeVerifier || !state) {
    throw new GoogleRedirectRecoveryError("missing_code");
  }

  const pending: PendingGoogleAuthRedirect = {
    version: 1,
    createdAt: Date.now(),
    clientId,
    redirectUri,
    codeVerifier,
    state,
    continuation: normalizeContinuation(input.continuation),
  };

  await SecureStore.setItemAsync(
    GOOGLE_REDIRECT_RECOVERY_STORAGE_KEY,
    JSON.stringify(pending),
  );
  hasLiveGoogleAuthSession = true;
}

export async function clearGoogleAuthRedirectRecovery(): Promise<void> {
  hasLiveGoogleAuthSession = false;
  capturedRedirectUrl = null;
  await SecureStore.deleteItemAsync(GOOGLE_REDIRECT_RECOVERY_STORAGE_KEY).catch(
    () => undefined,
  );
}

export function endGoogleAuthSessionKeepingRecovery(): void {
  hasLiveGoogleAuthSession = false;
  capturedRedirectUrl = null;
}

async function exchangeRedirectForIdToken(
  pending: PendingGoogleAuthRedirect,
  url: string,
): Promise<RecoveredGoogleAuthRedirect | null> {
  const callback = new URL(url);
  const returnedState = callback.searchParams.get("state")?.trim() ?? "";
  const code = callback.searchParams.get("code")?.trim() ?? "";

  if (!code) return null;
  if (!returnedState || returnedState !== pending.state) {
    throw new GoogleRedirectRecoveryError("state_mismatch");
  }

  const tokenResponse = await exchangeCodeAsync(
    {
      clientId: pending.clientId,
      redirectUri: pending.redirectUri,
      code,
      extraParams: { code_verifier: pending.codeVerifier },
    },
    Google.discovery,
  );
  const idToken = tokenResponse.idToken?.trim();
  if (!idToken) {
    throw new GoogleRedirectRecoveryError("missing_id_token");
  }

  return {
    idToken,
    continuation: pending.continuation,
  };
}

export function captureGoogleAuthRedirectIfLive(
  url: string | null | undefined,
): boolean {
  if (!url || !hasLiveGoogleAuthSession) return false;
  capturedRedirectUrl = url;
  return true;
}

export async function salvageLiveGoogleAuthRedirect(): Promise<RecoveredGoogleAuthRedirect | null> {
  const deadline = Date.now() + REDIRECT_SALVAGE_TIMEOUT_MS;

  let url = capturedRedirectUrl;
  while (!url && Date.now() < deadline) {
    await new Promise((resolve) =>
      setTimeout(resolve, REDIRECT_SALVAGE_POLL_MS),
    );
    url = capturedRedirectUrl;
  }

  capturedRedirectUrl = null;
  if (!url) return null;

  const pending = await readPendingGoogleAuthRedirect();
  if (!pending || !isMatchingRedirect(url, pending.redirectUri)) return null;

  return exchangeRedirectForIdToken(pending, url);
}

export async function recoverGoogleAuthRedirect(
  url: string | null | undefined,
): Promise<RecoveredGoogleAuthRedirect | null> {
  if (!url || hasLiveGoogleAuthSession) return null;

  const pending = await readPendingGoogleAuthRedirect();
  if (!pending || !isMatchingRedirect(url, pending.redirectUri)) return null;

  try {
    return await exchangeRedirectForIdToken(pending, url);
  } finally {
    await clearGoogleAuthRedirectRecovery();
  }
}
