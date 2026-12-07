
let fallbackMode = false;

const listeners = new Set<() => void>();

export function setFontFallbackMode(locked: boolean) {
  if (fallbackMode === locked) return;
  fallbackMode = locked;
  [...listeners].forEach((listener) => listener());
}

export function getFontFallbackMode(): boolean {
  return fallbackMode;
}

export function subscribeToFontMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isFontFallbackModeNow(): boolean {
  return fallbackMode;
}
