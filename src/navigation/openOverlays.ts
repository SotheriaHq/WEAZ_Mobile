import { useEffect } from 'react';

let openCount = 0;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

export function hasOpenOverlay(): boolean {
  return openCount > 0;
}

export function subscribeOpenOverlays(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRegisterOpenOverlay(open: boolean): void {
  useEffect(() => {
    if (!open) return undefined;
    openCount += 1;
    notify();
    return () => {
      openCount = Math.max(0, openCount - 1);
      notify();
    };
  }, [open]);
}
