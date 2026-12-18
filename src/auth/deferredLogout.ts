import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import { env } from '@/src/config/env';
import { createDeferredLogoutQueue } from '@/src/auth/deferredLogoutQueue';

const STORAGE_KEY = 'ARU_DEFERRED_LOGOUT_V1';
const native = Platform.OS !== 'web';
const queue = createDeferredLogoutQueue({
  baseUrl: native ? env.apiBaseUrl : '',
  now: Date.now,
  load: () => SecureStore.getItemAsync(STORAGE_KEY),
  save: (value) => SecureStore.setItemAsync(STORAGE_KEY, value),
  redeem: async (url, proof) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      // This transport cannot inject the active account, cookies, or auth retry.
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ proof }),
        signal: controller.signal,
      });
      return response.status;
    } finally {
      clearTimeout(timeout);
    }
  },
});

let timer: ReturnType<typeof setTimeout> | undefined;
let subscriberCount = 0;
let foreground = false;
let wakeVersion = 0;

function wake() {
  const version = ++wakeVersion;
  clearTimeout(timer);
  if (!native || !foreground || !subscriberCount) return;
  void queue.drain().then((next) => {
    if (version !== wakeVersion || !foreground || !subscriberCount || next === null) return;
    timer = setTimeout(wake, Math.max(250, next - Date.now()));
  }).catch(() => undefined);
}

export function watchDeferredLogouts() {
  if (!native) return () => undefined;
  subscriberCount++;
  foreground = AppState.currentState === 'active';
  const sub = AppState.addEventListener('change', (state) => {
    foreground = state === 'active';
    wake();
  });
  wake();
  return () => {
    subscriberCount--;
    sub.remove();
    if (!subscriberCount) {
      foreground = false;
      wake();
    }
  };
}

export function stageDeferredLogout(identity: string | null) {
  return queue.stage(identity).finally(wake);
}

export const rememberActiveLogoutProof = queue.remember;
