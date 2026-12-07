import { isWiezDebugEnabled } from '@/src/features/feed/utils/feedDiagnostics';

export type PerfChannel = 'NAV' | 'SCREEN' | 'CACHE' | 'API' | 'RENDER' | 'BOOT';

export const PERF_STAGE_T = {
  tap: 'T0',
  navigation_initiated: 'T1',
  transition_begin: 'T2',
  screen_mount: 'T3',
  first_meaningful_render: 'T4',
  cache_lookup_begin: 'T5',
  cache_result: 'T6',
  request_begin: 'T7',
  response_available: 'T8',
  data_usable: 'T9',
  skeleton_removed: 'T10',
} as const;

export type PerfStage = keyof typeof PERF_STAGE_T;

const CHANNEL_BY_STAGE: Record<PerfStage, PerfChannel> = {
  tap: 'NAV',
  navigation_initiated: 'NAV',
  transition_begin: 'NAV',
  screen_mount: 'SCREEN',
  first_meaningful_render: 'RENDER',
  cache_lookup_begin: 'CACHE',
  cache_result: 'CACHE',
  request_begin: 'API',
  response_available: 'API',
  data_usable: 'SCREEN',
  skeleton_removed: 'RENDER',
};

const ENABLED = isWiezDebugEnabled('nav');

const FLOW_WATCHDOG_MS = 10_000;

const MAX_BUFFERED_LINES = 600;

const now: () => number = (() => {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  if (perf && typeof perf.now === 'function') return () => perf.now!();
  return () => Date.now();
})();

type StageRecord = {
  firstAt: number;
  lastAt: number;
  count: number;
};

type Flow = {
  id: number;
  label: string;
  startedAt: number;
  stages: Map<string, StageRecord>;
  notes: string[];
  blockedMs: number;
  indicatorAt: number | null;
  worstCommit: { label: string; selfMs: number; inclusiveMs: number } | null;
  commitTotals: Map<string, { worstMs: number; count: number }>;
  handlerMs: number;
  touchQueueMs: number | null;
  renderCauses: Map<string, number>;
  requestPaths: Map<string, number>;
  userMutations: Map<string, number>;
  worstBlockMs: number;
  blockEvents: number;
  unattributedMs: number;
  gcMs: number;
  closed: boolean;
  watchdog: ReturnType<typeof setTimeout> | null;
};

type HermesInstrumentedStats = { js_gcTime?: number; js_heapSize?: number };

export function hermesStats(): HermesInstrumentedStats | null {
  try {
    const hermes = (globalThis as { HermesInternal?: { getInstrumentedStats?: () => HermesInstrumentedStats } })
      .HermesInternal;
    return hermes?.getInstrumentedStats?.() ?? null;
  } catch {
    return null;
  }
}

let flowSequence = 0;
let activeFlow: Flow | null = null;

let pendingLines: string[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function ringBuffer(): string[] | null {
  const g = globalThis as { __WIEZ_PERF_LOGS?: string[] };
  return Array.isArray(g.__WIEZ_PERF_LOGS) ? g.__WIEZ_PERF_LOGS : null;
}

function write(line: string) {
  pendingLines.push(line);

  const buffer = ringBuffer();
  if (buffer) {
    buffer.push(line);
    if (buffer.length > MAX_BUFFERED_LINES) {
      buffer.splice(0, buffer.length - MAX_BUFFERED_LINES);
    }
  }

  if (flushTimer !== null) return;
  flushTimer = setTimeout(flush, 900);
}

function flush() {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (pendingLines.length === 0) return;

  const lines = pendingLines;
  pendingLines = [];
  for (const line of lines) {
    if (__DEV__) console.log(line);
    else console.warn(line);
  }
}

function fmt(value: number): string {
  return value.toFixed(1);
}

function interval(
  flow: Flow,
  from: PerfStage,
  to: PerfStage,
  opts: { fromEnd?: 'first' | 'last'; toEnd?: 'first' | 'last' } = {},
): number | null {
  const start = flow.stages.get(from);
  const end = flow.stages.get(to);
  if (!start || !end) return null;
  const a = opts.fromEnd === 'last' ? start.lastAt : start.firstAt;
  const b = opts.toEnd === 'last' ? end.lastAt : end.firstAt;
  return b - a;
}

function intervalText(value: number | null): string {
  return value === null ? 'n/a' : `${fmt(value)}ms`;
}

function furthestStage(flow: Flow): string {
  let furthest: string | null = null;
  let furthestAt = -1;
  for (const [stage, record] of flow.stages.entries()) {
    if (record.lastAt <= furthestAt) continue;
    furthestAt = record.lastAt;
    furthest = stage;
  }
  if (furthest === null) return 'none';
  return `${furthest}@${fmt(furthestAt)}ms`;
}

function userSetBreakdown(flow: Flow, limit = 5): string {
  if (flow.userMutations.size === 0) return 'none';
  return Array.from(flow.userMutations.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([source, count]) => `${source}×${count}`)
    .join(',');
}

function pathBreakdown(flow: Flow, limit = 5): string {
  if (flow.requestPaths.size === 0) return 'none';
  return Array.from(flow.requestPaths.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([path, count]) => `${path}×${count}`)
    .join(',');
}

function causeBreakdown(flow: Flow, limit = 6): string {
  if (flow.renderCauses.size === 0) return 'none';
  return Array.from(flow.renderCauses.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key, count]) => `${key}×${count}`)
    .join(',');
}

function commitBreakdown(flow: Flow, limit = 6): string {
  if (flow.commitTotals.size === 0) return 'none';
  return Array.from(flow.commitTotals.entries())
    .sort((a, b) => b[1].count - a[1].count || b[1].worstMs - a[1].worstMs)
    .slice(0, limit)
    .map(([label, entry]) => `${label}=worst${fmt(entry.worstMs)}ms×${entry.count}`)
    .join(',');
}

function closeFlow(flow: Flow, reason: 'complete' | 'abandoned' | 'timeout') {
  if (flow.closed) return;
  flow.closed = true;
  if (flow.watchdog) {
    clearTimeout(flow.watchdog);
    flow.watchdog = null;
  }
  if (activeFlow === flow) activeFlow = null;

  const t0t4 = interval(flow, 'tap', 'first_meaningful_render');
  const parts = [
    `[WIEZ-PERF][SUMMARY] flow=${flow.label}`,
    /*
      Which build produced this line.

      The 2026-10-13 capture was read as evidence that a fix had not worked,
      and it turned out to have been taken on the build BEFORE the fix — the
      APK had been queued but never delivered. That cost a full round trip to
      establish, and it was only settled by noticing that one label's counts
      were inconsistent with the fix being present. A log that names its own
      build cannot be misattributed that way.

      `build` separates a release bundle from a debug one, which matters more
      than provenance: a debug build runs unminified with dev-only checks
      active, so its latency figures are not comparable to a release build's
      and must never be read as if they were.

      `sha` is injected at build time. `unknown` means the APK was not built by
      the workflow — a local or EAS build — which is itself worth knowing.
    */
    `build=${__DEV__ ? 'DEBUG-numbers-not-comparable' : 'release'}`,
    `sha=${process.env.EXPO_PUBLIC_BUILD_SHA || 'unknown'}`,
    `id=${flow.id}`,
    `reason=${reason}`,
    // The brief's four intervals, in its order.
    `T0->T1=${intervalText(interval(flow, 'tap', 'navigation_initiated'))}`,
    `T1->T3=${intervalText(interval(flow, 'navigation_initiated', 'screen_mount'))}`,
    `T3->T4=${intervalText(interval(flow, 'screen_mount', 'first_meaningful_render'))}`,
    `T4->T10=${intervalText(interval(flow, 'first_meaningful_render', 'skeleton_removed'))}`,
    // The headline number.
    `T0->T4=${intervalText(t0t4)}`,
    `T0->T10=${intervalText(interval(flow, 'tap', 'skeleton_removed'))}`,
    // Supporting detail, so a diagnosis does not rest on the spine alone.
    `T5->T6=${intervalText(interval(flow, 'cache_lookup_begin', 'cache_result'))}`,
    `T7->T8=${intervalText(interval(flow, 'request_begin', 'response_available'))}`,
    `apiWindow=${intervalText(
      interval(flow, 'request_begin', 'response_available', { toEnd: 'last' }),
    )}`,
    `requests=${flow.stages.get('request_begin')?.count ?? 0}`,
    `responses=${flow.stages.get('response_available')?.count ?? 0}`,
    `T9=${intervalText(flow.stages.get('data_usable')?.firstAt ?? null)}`,
    // How much of this flow the thread spent unavailable. The first capture
    // showed `apiWindow` an order of magnitude above `T7->T8` on nearly every
    // flow — nine requests spread over 6.8s with 350ms round trips — which
    // means the gaps were not network. This is the number that says so
    // directly instead of by inference.
    `blockedMs=${fmt(flow.blockedMs)}`,
    // One long stall or many short ones? Opposite fixes, and `blockedMs` alone
    // could never say which.
    `worstBlock=${fmt(flow.worstBlockMs)}ms×${flow.blockEvents}`,
    // How much of it was NOT a React commit: image decode, GC, native work.
    // High here means the render ledger is looking in the wrong place.
    `unattribMs=${fmt(flow.unattributedMs)}`,
    // Of the stalls, how much was the JS garbage collector, and how big the
    // heap it walks is. Separates "our code ran" from "memory pressure".
    `gcMs=${fmt(flow.gcMs)}`,
    `heapMB=${(() => {
      const heap = hermesStats()?.js_heapSize;
      return typeof heap === 'number' ? (heap / (1024 * 1024)).toFixed(0) : 'n/a';
    })()}`,
    // The furthest stage this flow reached. Every `reason=timeout` flow so far
    // has been unreadable past `T1->T3` without this.
    `lastStage=${furthestStage(flow)}`,
    // A tab kept alive by `freezeOnBlur` does not remount, so its mount effect
    // never re-runs and T3 cannot fire from a mount. Without this field a
    // revisit's `T1->T3=n/a` is ambiguous between "already mounted" and "never
    // arrived", and those are opposite diagnoses.
    `mounted=${flow.stages.has('screen_mount') ? 'yes' : 'no'}`,
    // Press -> the active pill on screen. Reported as very obviously late.
    `indicatorMs=${flow.indicatorAt === null ? 'n/a' : fmt(flow.indicatorAt)}`,
    // What the thread was actually doing. `blockedMs` without this ranks
    // stalls; it cannot attribute them, and a flow left open by a missing
    // terminal stage reports ten seconds of unrelated work as its own.
    // `self` attributes, `incl` shows what the subtree cost in total. Printing
    // only one of them has already misled a reading of this instrument.
    `worstCommit=${
      flow.worstCommit === null
        ? 'n/a'
        : `${flow.worstCommit.label}:self=${fmt(flow.worstCommit.selfMs)}ms` +
          `/incl=${fmt(flow.worstCommit.inclusiveMs)}ms`
    }`,
    // How long the press handler itself held the thread. The next press cannot
    // be seen until this returns, so it is the queueing delay a user feels as
    // "I pressed and nothing happened".
    `handlerMs=${flow.handlerMs === 0 ? 'n/a' : fmt(flow.handlerMs)}`,
    // How long the touch waited BEFORE the handler ran. `handlerMs` is the
    // block this press causes the next one; this is the block this press paid
    // for the last one. Relative to the session's best touch — see
    // `perfTouchQueueMs` — hence the baseline sample count travelling with it.
    `touchQueueMs=${flow.touchQueueMs === null ? 'n/a' : fmt(flow.touchQueueMs)}`,
    `baseN=${touchClockSamples}`,
    // The flow's render shape, counts included. A count is frequently the
    // finding: repeated commits of a memoized row mean its comparator is being
    // defeated, and no single `worstCommit` figure can say that.
    `commits=${commitBreakdown(flow)}`,
    // What SCHEDULED those commits. `X:parent` means nothing X reads changed,
    // so the render was forced from above and the cause is one level up.
    `causes=${causeBreakdown(flow)}`,
    // WHICH endpoints, not just how many. A high `requests=` with one path
    // dominating is a refetch loop; spread evenly it is a fan-out.
    `paths=${pathBreakdown(flow)}`,
    // WHICH setter replaced the auth user. `causes=P:Auth:user` says it
    // happened; this says who did it.
    `userSet=${userSetBreakdown(flow)}`,
  ];
  if (flow.notes.length > 0) parts.push(`notes=${flow.notes.join(',')}`);

  write(parts.join(' '));
  flush();
}

export function perfBeginFlow(label: string): void {
  if (!ENABLED) return;
  if (activeFlow) closeFlow(activeFlow, 'abandoned');

  const flow: Flow = {
    id: ++flowSequence,
    label,
    startedAt: now(),
    stages: new Map(),
    notes: [],
    blockedMs: 0,
    indicatorAt: null,
    worstCommit: null,
    commitTotals: new Map(),
    handlerMs: 0,
    touchQueueMs: null,
    renderCauses: new Map(),
    requestPaths: new Map(),
    userMutations: new Map(),
    worstBlockMs: 0,
    blockEvents: 0,
    unattributedMs: 0,
    gcMs: 0,
    closed: false,
    watchdog: null,
  };
  flow.watchdog = setTimeout(() => closeFlow(flow, 'timeout'), FLOW_WATCHDOG_MS);
  activeFlow = flow;

  perfMark('tap', { flow: label });
}

export function perfBeginFlowIfNew(label: string): void {
  if (!ENABLED) return;
  if (activeFlow && !activeFlow.closed && activeFlow.label === label) return;
  perfBeginFlow(label);
}

export function perfMark(
  stage: PerfStage,
  meta?: { flow?: string; detail?: string },
): void {
  if (!ENABLED) return;
  const flow = activeFlow;
  if (!flow || flow.closed) return;

  if (stage === 'request_begin' && meta?.detail) {
    const path = meta.detail;
    const seen = flow.requestPaths.get(path);
    if (seen !== undefined) {
      flow.requestPaths.set(path, seen + 1);
    } else if (flow.requestPaths.size < 24) {
      flow.requestPaths.set(path, 1);
    }
  }

  const at = now() - flow.startedAt;
  const existing = flow.stages.get(stage);
  if (existing) {
    existing.lastAt = at;
    existing.count += 1;
  } else {
    flow.stages.set(stage, { firstAt: at, lastAt: at, count: 1 });
  }

  const channel = CHANNEL_BY_STAGE[stage];
  const detail = meta?.detail ? ` detail=${meta.detail}` : '';
  write(
    `[WIEZ-PERF][${channel}] ${PERF_STAGE_T[stage]} stage=${stage} flow=${flow.label}` +
      ` id=${flow.id} atMs=${fmt(at)} tMono=${fmt(now())}${detail}`,
  );

  if (stage === 'skeleton_removed') closeFlow(flow, 'complete');
}

export function perfNote(
  channel: PerfChannel,
  event: string,
  detail?: string,
): void {
  if (!ENABLED) return;
  const flow = activeFlow;
  const at = flow && !flow.closed ? now() - flow.startedAt : null;
  const scope = flow && !flow.closed ? ` flow=${flow.label} id=${flow.id}` : '';
  const offset = at === null ? '' : ` atMs=${fmt(at)}`;
  write(
    `[WIEZ-PERF][${channel}] event=${event}${scope}${offset}` +
      ` tMono=${fmt(now())}${detail ? ` detail=${detail}` : ''}`,
  );
}

export function perfRecordIndicatorVisible(): void {
  if (!ENABLED) return;
  if (!activeFlow || activeFlow.closed) return;
  if (activeFlow.indicatorAt !== null) return;
  activeFlow.indicatorAt = now() - activeFlow.startedAt;
}

export function perfAddBlockedMs(ms: number, unattributedMs = 0, gcMs = 0): void {
  if (!ENABLED) return;
  if (!activeFlow || activeFlow.closed) return;
  activeFlow.blockedMs += ms;
  if (ms > activeFlow.worstBlockMs) activeFlow.worstBlockMs = ms;
  activeFlow.unattributedMs += unattributedMs;
  activeFlow.gcMs += gcMs;
  activeFlow.blockEvents += 1;
}

export function perfRecordCommit(
  label: string,
  selfMs: number,
  inclusiveMs: number,
): void {
  if (!ENABLED) return;
  if (!activeFlow || activeFlow.closed) return;
  const running = activeFlow.commitTotals.get(label);
  if (running) {
    if (selfMs > running.worstMs) running.worstMs = selfMs;
    running.count += 1;
  } else {
    activeFlow.commitTotals.set(label, { worstMs: selfMs, count: 1 });
  }

  if (activeFlow.worstCommit !== null && activeFlow.worstCommit.selfMs >= selfMs) return;
  activeFlow.worstCommit = { label, selfMs, inclusiveMs };
}

export function perfRecordHandlerMs(ms: number): void {
  if (!ENABLED) return;
  if (!activeFlow || activeFlow.closed) return;
  if (ms > activeFlow.handlerMs) activeFlow.handlerMs = ms;
}

let touchClockOffset = Number.POSITIVE_INFINITY;
let touchClockSamples = 0;

export function perfTouchQueueMs(nativeTimestamp: number | undefined): number | null {
  if (!ENABLED) return null;
  if (typeof nativeTimestamp !== 'number') return null;
  if (!Number.isFinite(nativeTimestamp) || nativeTimestamp <= 0) return null;
  const offset = now() - nativeTimestamp;
  if (!Number.isFinite(offset)) return null;
  touchClockSamples += 1;
  if (offset < touchClockOffset) {
    touchClockOffset = offset;
    return 0;
  }
  return offset - touchClockOffset;
}

export function perfRecordTouchQueue(ms: number | null): void {
  if (!ENABLED) return;
  if (ms === null) return;
  if (!activeFlow || activeFlow.closed) return;
  if (activeFlow.touchQueueMs === null || ms > activeFlow.touchQueueMs) {
    activeFlow.touchQueueMs = ms;
  }
}

export function perfRecordUserMutation(source: string): void {
  if (!ENABLED) return;
  if (!activeFlow || activeFlow.closed) return;
  const seen = activeFlow.userMutations.get(source);
  if (seen !== undefined) {
    activeFlow.userMutations.set(source, seen + 1);
    return;
  }
  if (activeFlow.userMutations.size >= 24) return;
  activeFlow.userMutations.set(source, 1);
}

export function perfRecordRenderCause(label: string, cause: string): void {
  if (!ENABLED) return;
  if (!activeFlow || activeFlow.closed) return;
  const key = `${label}:${cause}`;
  const running = activeFlow.renderCauses.get(key);
  if (running === undefined) {
    if (activeFlow.renderCauses.size >= 24) return;
    activeFlow.renderCauses.set(key, 1);
    return;
  }
  activeFlow.renderCauses.set(key, running + 1);
}

export function perfAnnotate(note: string): void {
  if (!ENABLED) return;
  if (!activeFlow || activeFlow.closed) return;
  if (activeFlow.notes.length >= 8) return;
  if (!activeFlow.notes.includes(note)) activeFlow.notes.push(note);
}

export function perfActiveFlowLabel(): string | null {
  if (!ENABLED) return null;
  return activeFlow && !activeFlow.closed ? activeFlow.label : null;
}

export function perfEnabled(): boolean {
  return ENABLED;
}

export function perfFlush(): void {
  if (!ENABLED) return;
  flush();
}

if (ENABLED) {
  const g = globalThis as {
    __WIEZ_PERF_LOGS?: string[];
    __WIEZ_PERF?: Record<string, unknown>;
  };
  g.__WIEZ_PERF_LOGS = g.__WIEZ_PERF_LOGS ?? [];
  g.__WIEZ_PERF = {
    all: () => ringBuffer()?.slice() ?? [],
    summaries: () =>
      (ringBuffer() ?? []).filter((line) => line.includes('[SUMMARY]')),
    last: () => {
      const buffer = ringBuffer() ?? [];
      const ids = buffer
        .map((line) => /\bid=(\d+)/.exec(line)?.[1])
        .filter((value): value is string => Boolean(value));
      const lastId = ids[ids.length - 1];
      return lastId ? buffer.filter((line) => line.includes(`id=${lastId}`)) : [];
    },
    clear: () => {
      const buffer = ringBuffer();
      if (buffer) buffer.length = 0;
    },
    flush: perfFlush,
  };
  console.warn('[WIEZ-PERF][BOOT] instrumentation active (monotonic clock)');
}
