import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export const CONSENT_VERSION = 1;
export const CONSENT_STORAGE_KEY = 'wiez.consent';
export const CONSENT_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

export type ConsentRecord = {
  version: number;
  decidedAt: string;
  analytics: boolean;
};

export type ConsentState = {
  ready: boolean;
  record: ConsentRecord | null;
  decided: boolean;
};

let state: ConsentState = { ready: false, record: null, decided: false };
const listeners = new Set<() => void>();

const publish = (next: ConsentState) => {
  state = next;
  for (const listener of listeners) listener();
};

export const parseConsentRecord = (raw: string | null, now = Date.now()): ConsentRecord | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ConsentRecord>;
    if (parsed?.version !== CONSENT_VERSION) return null;
    const decidedAt = Date.parse(String(parsed.decidedAt ?? ''));
    if (!Number.isFinite(decidedAt) || now - decidedAt > CONSENT_MAX_AGE_MS) return null;
    return {
      version: CONSENT_VERSION,
      decidedAt: String(parsed.decidedAt),
      analytics: parsed.analytics === true,
    };
  } catch {
    return null;
  }
};

let loading: Promise<void> | null = null;

export function loadConsent(): Promise<void> {
  if (state.ready) return Promise.resolve();
  if (loading) return loading;
  loading = AsyncStorage.getItem(CONSENT_STORAGE_KEY)
    .then((raw) => parseConsentRecord(raw))
    .catch(() => null)
    .then((record) => {
      if (state.ready) return;
      publish({ ready: true, record, decided: record !== null });
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

export const getConsentState = (): ConsentState => state;

export const analyticsPermitted = (): boolean => state.record?.analytics === true;

export const subscribeConsent = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function saveAnalyticsConsent(analytics: boolean) {
  const record: ConsentRecord = {
    version: CONSENT_VERSION,
    decidedAt: new Date().toISOString(),
    analytics,
  };
  publish({ ready: true, record, decided: true });
  void AsyncStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record)).catch(() => undefined);
}

export const useConsent = (): ConsentState =>
  useSyncExternalStore(subscribeConsent, getConsentState, getConsentState);
