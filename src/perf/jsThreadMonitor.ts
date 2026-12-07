import { AppState } from 'react-native';

import { drainCommitAttribution, lastDrainUnattributedMs } from '@/src/perf/commitCost';
import {
  hermesStats,
  perfAddBlockedMs,
  perfAnnotate,
  perfEnabled,
  perfNote,
} from '@/src/perf/wiezPerf';

const SAMPLE_MS = 100;

const BLOCK_THRESHOLD_MS = 80;

let blockedMsTotal = 0;
let worstBlockMs = 0;
let blockEvents = 0;
let timer: ReturnType<typeof setInterval> | null = null;

const now: () => number = (() => {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  if (perf && typeof perf.now === 'function') return () => perf.now!();
  return () => Date.now();
})();

export function startJsThreadMonitor(): () => void {
  if (!perfEnabled() || timer !== null) return () => undefined;

  let previous = now();
  let foreground = AppState.currentState === 'active';
  const appStateSubscription = AppState.addEventListener('change', (state) => {
    foreground = state === 'active';
    previous = now();
  });
  let previousGcSeconds = hermesStats()?.js_gcTime ?? 0;
  timer = setInterval(() => {
    const current = now();
    const drift = current - previous - SAMPLE_MS;
    previous = current;
    const gcSeconds = hermesStats()?.js_gcTime ?? previousGcSeconds;
    const gcMs = Math.max(0, (gcSeconds - previousGcSeconds) * 1000);
    previousGcSeconds = gcSeconds;
    if (!foreground) return;
    if (drift < BLOCK_THRESHOLD_MS) return;

    blockedMsTotal += drift;
    blockEvents += 1;
    if (drift > worstBlockMs) worstBlockMs = drift;

    perfNote(
      'RENDER',
      'js_thread_blocked',
      `${drift.toFixed(0)}ms gc=${gcMs.toFixed(0)}ms by=${drainCommitAttribution(drift)}`,
    );
    perfAnnotate('js_thread_blocked');
    perfAddBlockedMs(drift, lastDrainUnattributedMs(), gcMs);
  }, SAMPLE_MS);

  return () => {
    appStateSubscription.remove();
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function jsThreadBlockStats(): {
  blockedMsTotal: number;
  worstBlockMs: number;
  blockEvents: number;
} {
  return { blockedMsTotal, worstBlockMs, blockEvents };
}

export function resetJsThreadBlockStats(): void {
  blockedMsTotal = 0;
  worstBlockMs = 0;
  blockEvents = 0;
}
