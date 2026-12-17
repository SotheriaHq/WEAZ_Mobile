// Expo may see the launch URL before React mounts, even when Linking misses
// it. Keep that copy in memory only; it is never an instruction to verify.
let pending: string | null = null;
let listener: ((url: string) => void) | null = null;

export function recordExplicitVerificationLaunch(url: string): void {
  if (listener) listener(url);
  else pending = url;
}

export function subscribeExplicitVerificationLaunch(onUrl: (url: string) => void): () => void {
  listener = onUrl;
  if (pending) {
    const url = pending;
    pending = null;
    onUrl(url);
  }
  return () => {
    if (listener === onUrl) listener = null;
  };
}
