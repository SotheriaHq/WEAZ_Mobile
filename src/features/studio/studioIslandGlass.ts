import { useSyncExternalStore } from 'react';

let pageRefracts = false;
const listeners = new Set<() => void>();

export function setStudioPageRefractsIsland(next: boolean): void {
  if (next === pageRefracts) return;
  pageRefracts = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): boolean {
  return pageRefracts;
}

export function useStudioPageRefractsIsland(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
