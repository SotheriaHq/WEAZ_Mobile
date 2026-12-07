import { useLayoutEffect, useRef } from 'react';

import {
  perfEnabled,
  perfRecordCommit,
  perfRecordHandlerMs,
  perfRecordRenderCause,
} from '@/src/perf/wiezPerf';

const MIN_RECORDED_MS = 8;

const DEFAULT_REPORT_LIMIT = 3;

type CostEntry = {
  totalMs: number;
  worstMs: number;
  count: number;
};

let completedSelfTotal = 0;

const windowCosts = new Map<string, CostEntry>();

const now: () => number = (() => {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  if (perf && typeof perf.now === 'function') return () => perf.now!();
  return () => Date.now();
})();

let taskEpoch = 0;
let taskEpochTickScheduled = false;

function currentTaskEpoch(): number {
  if (!taskEpochTickScheduled) {
    taskEpochTickScheduled = true;
    setTimeout(() => {
      taskEpoch += 1;
      taskEpochTickScheduled = false;
    }, 0);
  }
  return taskEpoch;
}

function record(label: string, selfMs: number, inclusiveMs: number): void {
  if (selfMs < MIN_RECORDED_MS && inclusiveMs < MIN_RECORDED_MS) return;
  const existing = windowCosts.get(label);
  if (existing) {
    existing.totalMs += selfMs;
    existing.count += 1;
    if (selfMs > existing.worstMs) existing.worstMs = selfMs;
  } else {
    windowCosts.set(label, { totalMs: selfMs, worstMs: selfMs, count: 1 });
  }
  perfRecordCommit(label, selfMs, inclusiveMs);
}

export function useCommitCost(label: string): void {
  const startedAt = useRef(0);
  const descendantSelfAtStart = useRef(0);
  const renderEpoch = useRef(-1);
  startedAt.current = perfEnabled() ? now() : 0;
  renderEpoch.current = startedAt.current === 0 ? -1 : currentTaskEpoch();
  descendantSelfAtStart.current = completedSelfTotal;

  useLayoutEffect(() => {
    if (!perfEnabled() || startedAt.current === 0) return;
    const renderedThisTask = renderEpoch.current === taskEpoch;
    if (!renderedThisTask) {
      startedAt.current = 0;
      return;
    }
    const inclusive = now() - startedAt.current;
    const descendants = completedSelfTotal - descendantSelfAtStart.current;
    const self = Math.max(0, inclusive - descendants);
    completedSelfTotal += self;
    record(label, self, inclusive);
  });
}

export function measureSyncBlock<T>(label: string, run: () => T): T {
  if (!perfEnabled()) return run();
  const startedAt = now();
  try {
    return run();
  } finally {
    const elapsed = now() - startedAt;
    record(label, elapsed, elapsed);
  }
}

export function measurePressHandler<T>(run: () => T): T {
  if (!perfEnabled()) return run();
  const startedAt = now();
  try {
    return run();
  } finally {
    const elapsed = now() - startedAt;
    record('PressHandler', elapsed, elapsed);
    perfRecordHandlerMs(elapsed);
  }
}

let lastUnattributedMs = 0;

export function lastDrainUnattributedMs(): number {
  return lastUnattributedMs;
}

export function drainCommitAttribution(
  observedMs: number,
  limit: number = DEFAULT_REPORT_LIMIT,
): string {
  if (windowCosts.size === 0) {
    lastUnattributedMs = observedMs;
    return `unattributed=${observedMs.toFixed(0)}ms`;
  }

  const ranked = Array.from(windowCosts.entries()).sort(
    (a, b) => b[1].totalMs - a[1].totalMs,
  );
  windowCosts.clear();

  let accounted = 0;
  for (const [, entry] of ranked) accounted += entry.totalMs;

  const top = ranked
    .slice(0, limit)
    .map(([label, entry]) =>
      entry.count > 1
        ? `${label}=${entry.totalMs.toFixed(0)}ms×${entry.count}`
        : `${label}=${entry.totalMs.toFixed(0)}ms`,
    );

  const unattributed = Math.max(0, observedMs - accounted);
  lastUnattributedMs = unattributed;
  top.push(`unattributed=${unattributed.toFixed(0)}ms`);
  return top.join(',');
}

export function resetCommitAttribution(): void {
  windowCosts.clear();
}

export function useRenderCause(label: string, inputs: Record<string, unknown>): void {
  const previous = useRef<Record<string, unknown> | null>(null);

  if (perfEnabled()) {
    const prior = previous.current;
    if (prior === null) {
      perfRecordRenderCause(label, 'mount');
    } else {
      let changed = '';
      for (const key in inputs) {
        if (Object.is(inputs[key], prior[key])) continue;
        changed = changed === '' ? key : `${changed}+${key}`;
      }
      perfRecordRenderCause(label, changed === '' ? 'parent' : changed);
    }
    previous.current = { ...inputs };
  }
}
