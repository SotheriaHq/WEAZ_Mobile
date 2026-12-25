import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { subscribeTransportRecovery } from './transportRecoverySignal';

// A finite ladder, not a permanent connectivity poll. The focused screen's
// genuine request is the probe (no duplicate /health request).
export const FOREGROUND_RETRY_DELAYS = [2000, 5000, 12000, 25000, 45000] as const;
export function useBoundedForegroundRetry({ enabled, scope, retry }: {
  enabled: boolean; scope: string | number; retry: () => Promise<unknown>;
}) {
  const latest = useRef({ scope, retry });
  latest.current = { scope, retry };
  useEffect(() => {
    if (!enabled) return;
    let disposed = false, active = AppState.currentState === 'active', index = 0, running = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => { if (timer) clearTimeout(timer); timer = undefined; };
    const schedule = (immediate = false) => {
      if (disposed || !active || running || timer || index >= FOREGROUND_RETRY_DELAYS.length || latest.current.scope !== scope) return;
      timer = setTimeout(async () => {
        timer = undefined;
        if (disposed || !active || latest.current.scope !== scope) return;
        index++;
        running = true;
        try { await latest.current.retry(); } catch { /* retain genuine failure state */ }
        finally { running = false; schedule(); }
      }, immediate ? 0 : FOREGROUND_RETRY_DELAYS[index]);
    };
    const subscription = AppState.addEventListener('change', next => {
      const wasActive = active;
      active = next === 'active';
      if (!active) clear();
      else if (!wasActive) { index = 0; schedule(); }
    });
    const unsubscribeRecovery = subscribeTransportRecovery(() => {
      if (!active || disposed || running || latest.current.scope !== scope) return;
      index = 0; clear(); schedule(true);
    });
    schedule();
    return () => { disposed = true; clear(); subscription.remove(); unsubscribeRecovery(); };
  }, [enabled, scope]);
}
