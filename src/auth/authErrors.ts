
export type GoogleSignInFailure =
  | 'cancelled'
  /** This build shipped without `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID`. Retrying cannot help. */
  | 'not-configured'
  /** The auth request or its PKCE material has not finished loading yet. */
  | 'not-ready'
  /** `expo-auth-session` already has a session open; only one can run at a time. */
  | 'already-running'
  /** Google returned from the browser without an authorization code. */
  | 'no-code'
  /** The code exchanged, but Google's response carried no ID token. */
  | 'no-token'
  /** Anything not covered above. */
  | 'unavailable';

export class GoogleSignInError extends Error {
  readonly reason: GoogleSignInFailure;
  readonly code: string;

  constructor(reason: GoogleSignInFailure, message: string, code: string) {
    super(message);
    this.name = 'GoogleSignInError';
    this.reason = reason;
    this.code = code;
  }
}

const googleFailure = (
  reason: GoogleSignInFailure,
  code: string,
  message: string,
) => new GoogleSignInError(reason, `${message} (${code})`, code);

export const googleSignInCancelled = () =>
  new GoogleSignInError('cancelled', 'Google sign-in was cancelled.', 'GS-CANCELLED');

export const googleSignInNotConfigured = () =>
  googleFailure(
    'not-configured',
    'GS-CONFIG',
    "Google sign-in isn't available in this version of the app.",
  );

export const googleSignInNotReady = () =>
  googleFailure(
    'not-ready',
    'GS-READY',
    'Google sign-in is still starting up. Give it a moment and try again.',
  );

export const googleSignInAlreadyRunning = () =>
  googleFailure(
    'already-running',
    'GS-BUSY',
    'A Google sign-in is already open. Finish or close that one first.',
  );

export const googleSignInNoCode = () =>
  googleFailure(
    'no-code',
    'GS-NOCODE',
    'Google closed without completing sign-in. Please try again.',
  );

export const googleSignInNoToken = () =>
  googleFailure(
    'no-token',
    'GS-NOTOKEN',
    "Google signed you in, but didn't return a token we could use.",
  );

export const googleSignInUnavailable = () =>
  googleFailure(
    'unavailable',
    'GS-UNKNOWN',
    "We couldn't finish signing you in with Google. Please try again in a moment.",
  );

export class AuthRequestError extends Error {
  readonly code?: string;
  readonly status?: number;

  constructor(message: string, options: { code?: string; status?: number } = {}) {
    super(message);
    this.name = 'AuthRequestError';
    this.code = options.code;
    this.status = options.status;
  }
}

export function extractAuthErrorCode(error: unknown): string | undefined {
  const code = (error as { response?: { data?: { code?: unknown } } })?.response?.data?.code;
  return typeof code === 'string' && code.trim() ? code.trim() : undefined;
}

export const GENERIC_AUTH_ERROR_MESSAGE =
  'Something went wrong on our side. Please try again in a moment.';

export function getAuthErrorMessage(error: unknown): string {
  if (error instanceof GoogleSignInError) return error.message;
  if (error instanceof AuthRequestError && error.message.trim()) return error.message;
  return GENERIC_AUTH_ERROR_MESSAGE;
}
