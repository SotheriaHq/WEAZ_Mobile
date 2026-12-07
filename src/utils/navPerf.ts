import { isWiezDebugEnabled } from '@/src/features/feed/utils/feedDiagnostics';
import { bridgeNavPerfStage } from '@/src/perf/navPerfBridge';

type NavStage =
  | 'tap'
  | 'tap_start'
  | 'pressed_feedback_visible'
  | 'active_indicator_intent'
  | 'active_indicator_visible'
  | 'frame_yield_before_route'
  | 'navigation_called'
  | 'route_call'
  | 'path_changed'
  | 'screen_mounted'
  | 'shell_visible'
  | 'first_visible_ui'
  | 'bag_sheet_opened'
  // usable_ui = the user can actually act (footer/actions reachable, form
  // interactive) — distinct from first_visible_ui (something merely appeared).
  | 'usable_ui'
  | 'footer_actions_visible'
  | 'options_sheet_opened'
  | 'profile_image_loaded'
  | 'data_ready'
  // background_data_ready = non-critical data (counts/signals/diagnostics)
  // settled; it must never gate usable_ui.
  | 'background_data_ready';

let activeFlow: string | null = null;
let tapAt = 0;
let flowEnded = false;
let pendingLogFlush: ReturnType<typeof setTimeout> | null = null;
let pendingLogLines: string[] = [];

const NAV_PERF_ENABLED = isWiezDebugEnabled('nav');

const MAX_BUFFERED_LOG_LINES = 400;

if (NAV_PERF_ENABLED && typeof globalThis !== 'undefined') {
  (globalThis as any).__NAV_PERF_LOGS = (globalThis as any).__NAV_PERF_LOGS || [];
  (global as any).__NAV_PERF_LOGS = (globalThis as any).__NAV_PERF_LOGS;
}

function attachNavPerfHelpers() {
  const g = (typeof globalThis !== 'undefined' ? globalThis : (typeof global !== 'undefined' ? global : {})) as any;
  if (g.__NAV_PERF_LOGS) {
    if (!g.__navClear) {
      g.__navClear = () => { g.__NAV_PERF_LOGS.length = 0; console.log('[NAV_PERF] logs cleared'); };
    }
    g.__navLast = (n = 20) => g.__NAV_PERF_LOGS.slice(-n);
    g.__navTable = (n = 25) => {
      const s = g.__NAV_PERF_LOGS.slice(-n);
      console.table(s);
      return s;
    };

    g.__NAV_PERF_LOGS.sequence = (n = 25) => {
      return g.__NAV_PERF_LOGS.slice(-n).map((l: string) => {
        const ev = (l.match(/event=([^ ]+)/) || [])[1] || '';
        const d = (l.match(/deltaMs=([^ ]+)/) || [])[1] || '';
        return ev + ' +' + d + 'ms';
      }).join('\n');
    };

    if (!g.__NAV_PERF_LOGS.clear) g.__NAV_PERF_LOGS.clear = g.__navClear;
    g.__NAV_PERF_LOGS.last = g.__navLast;
    g.__NAV_PERF_LOGS.table = g.__navTable;

    g.__NAV_PERF_LOGS.show = (n = 20) => g.__NAV_PERF_LOGS.slice(-n);

    g.__NAV_PERF_LOGS.dump = (n = 20) => {
      const slice = g.__NAV_PERF_LOGS.slice(-n);
      console.log(slice.join('\n'));
      return slice;
    };

    g.__NAV_PERF_LOGS.capture = (label = '') => {
      const slice = g.__NAV_PERF_LOGS.slice(-25);
      console.log(`\n=== CAPTURE${label ? ' ' + label : ''} ===`);
      console.table(slice);
      return slice;
    };

    g.__NAV_PERF_LOGS.seq = (n = 25) => {
      const s = g.__NAV_PERF_LOGS.slice(-n);
      const lines = s.map((l: string) => {
        const ev = (l.match(/event=([^ ]+)/) || [])[1] || '';
        const d = (l.match(/deltaMs=(\d+)/) || [])[1] || '';
        return `${ev} +${d}ms`;
      });
      console.log(lines.join('  →  '));
      return lines;
    };

    g.__NAV_PERF_LOGS.fullTrace = (n = 30) => {
      const s = g.__NAV_PERF_LOGS.slice(-n);
      const out = s.map((l: string) => {
        const ev = (l.match(/event=([^ ]+)/) || [])[1] || '';
        const d = (l.match(/deltaMs=([^ ]+)/) || [])[1] || '';
        const r = (l.match(/route=([^ ]+)/) || [])[1] || '';
        return `${r} | ${ev} | +${d}ms`;
      });
      console.log(out.join('\n'));
      return out;
    };

    g.__NAV_PERF_LOGS.seqStr = (n = 25) => {
      return g.__NAV_PERF_LOGS.slice(-n).map((l: string) => {
        const ev = (l.match(/event=([^ ]+)/) || [])[1] || '';
        const d = (l.match(/deltaMs=([^ ]+)/) || [])[1] || '';
        return ev + ' +' + d + 'ms';
      }).join('\n');
    };

    g.__NAV_PERF_LOGS.summary = (n = 30) => {
      const s = g.__NAV_PERF_LOGS.slice(-n);
      const get = (needle: string) => {
        const line = s.find((l: string) => l.includes(needle));
        return line ? line.match(/deltaMs=(\d+)/)?.[1] || 'n/a' : 'n/a';
      };
      console.log({
        tap_to_route_call: get('route_call_start'),
        route_call_to_path_changed: get('path_changed'),
        path_to_shell: get('shell_visible'),
        shell_to_first_ui: get('first_visible_ui'),
        total_to_data_ready: get('data_ready')
      });
    };

    g.__NAV_PERF_LOGS.reset = () => { g.__NAV_PERF_LOGS.length = 0; console.log('[NAV_PERF] cleared'); };

    g.__NAV_PERF_LOGS.show = g.__NAV_PERF_LOGS.show;
    g.__NAV_PERF_LOGS.dump = g.__NAV_PERF_LOGS.dump;

    if (!g.__navHelpersLogged) {
      g.__navHelpersLogged = true;
      // console.log('[NAV_PERF] helpers ready: use __NAV_PERF_LOGS.table(20) or __navTable(20)');
    }
  }
}
if (NAV_PERF_ENABLED) {
  attachNavPerfHelpers();

  setTimeout(attachNavPerfHelpers, 0);
  setTimeout(attachNavPerfHelpers, 300);
  setTimeout(attachNavPerfHelpers, 1000);
  setTimeout(attachNavPerfHelpers, 2000);
}

const enabled = () => NAV_PERF_ENABLED;

let currentSource: string | null = null;
let currentTarget: string | null = null;
let currentPathname: string | null = null;

function buildPerfLine(stage: string, flow: string, extra?: { source?: string | null; target?: string | null; pathname?: string | null }) {
  const sinceTap = tapAt ? Date.now() - tapAt : null;
  const route = flow || 'unknown';
  const source = extra?.source ?? currentSource ?? '';
  const target = extra?.target ?? currentTarget ?? route;
  const pathname = extra?.pathname ?? currentPathname ?? '';
  const t = Date.now();
  const deltaPart = sinceTap != null ? ` deltaMs=${sinceTap}` : '';
  return `[NAV_PERF] route=${route} source=${source} target=${target} event=${stage} t=${t}${deltaPart} pathname=${pathname}`;
}

const emit = (stage: string, flow: string, extra?: { source?: string | null; target?: string | null; pathname?: string | null }) => {
  if (!enabled()) return;

  bridgeNavPerfStage(stage, flow);

  const line = buildPerfLine(stage, flow, extra);

  pendingLogLines.push(line);
  const buffer = typeof globalThis !== 'undefined' ? (globalThis as any).__NAV_PERF_LOGS : null;
  if (Array.isArray(buffer)) {
    buffer.push(line);
    if (buffer.length > MAX_BUFFERED_LOG_LINES) {
      buffer.splice(0, buffer.length - MAX_BUFFERED_LOG_LINES);
    }
  }
  if (pendingLogFlush !== null) return;

  pendingLogFlush = setTimeout(() => {
    pendingLogFlush = null;
    const lines = pendingLogLines;
    pendingLogLines = [];
    lines.forEach((nextLine) => {
      console.log(nextLine);
      if (!__DEV__) {
        console.warn(nextLine);
      }
    });
  }, 1200);
};

function setNavContext(source?: string | null, target?: string | null, pathname?: string | null) {
  if (source) currentSource = source;
  if (target) currentTarget = target;
  if (pathname) currentPathname = pathname;
}

let drillDownFlowReadyListener: ((flow: string) => void) | null = null;

export function setDrillDownFlowReadyListener(listener: ((flow: string) => void) | null) {
  drillDownFlowReadyListener = listener;
}

export const navPerf = {
  tap(flow: string) {
    if (!enabled()) return;
    if (activeFlow !== flow || flowEnded) {
      activeFlow = flow;
      tapAt = Date.now();
      flowEnded = false;
    }
    emit('tap_start', flow);
  },
  pressedFeedbackVisible(flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('pressed_feedback_visible', f);
  },
  activeIndicatorIntent(flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('active_indicator_intent', f);
  },
  activeIndicatorVisible(flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('active_indicator_visible', f);
  },
  frameYieldBeforeRoute(flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('frame_yield_before_route', f);
  },
  navigationCalled(flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('route_call', f);
  },
  pathChanged(pathname: string, flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('path_changed', `${f} ${pathname}`);
  },
  screenMounted(flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('screen_mounted', f);
  },
  shellVisible(flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('shell_visible', f);
  },
  firstVisibleUi(flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('first_visible_ui', f);
  },
  bagSheetOpened(flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('bag_sheet_opened', f);
  },
  mark(stage: string, flow?: string) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit(stage, f);
  },
  dataReady(flow?: string) {
    const f = flow ?? activeFlow;
    if (f) drillDownFlowReadyListener?.(f);
    if (!enabled()) return;
    if (f) emit('data_ready', f);
    flowEnded = true;
  },


  tapPressIn(flow: string, meta?: { source?: string; target?: string; pathname?: string }) {
    if (!enabled()) return;
    setNavContext(meta?.source, meta?.target, meta?.pathname);
    if (activeFlow !== flow || flowEnded) {
      activeFlow = flow;
      tapAt = Date.now();
      flowEnded = false;
    }
    emit('tap_press_in', flow, meta);
  },

  optimisticActiveSet(flow?: string, meta?: { source?: string; target?: string; pathname?: string }) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('optimistic_active_set', f, meta);
  },

  routeScheduled(flow?: string, meta?: { source?: string; target?: string; pathname?: string }) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('route_scheduled', f, meta);
  },

  routeCallStart(flow?: string, meta?: { source?: string; target?: string; pathname?: string }) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('route_call_start', f, meta);
  },

  routeCallEnd(flow?: string, meta?: { source?: string; target?: string; pathname?: string }) {
    if (!enabled()) return;
    const f = flow ?? activeFlow;
    if (f) emit('route_call_end', f, meta);
  },

  setContext(source?: string | null, target?: string | null, pathname?: string | null) {
    setNavContext(source, target, pathname);
  },

  navigation_lock_released(target?: string | null, _reason?: string) {
    if (!enabled()) return;
    emit('navigation_lock_released', activeFlow ?? 'nav', { target });
  },
};

if (enabled()) {
  console.log(
    '[NAV_PERF] instrumentation active — raw EXPO_PUBLIC_DEBUG_NAV =',
    JSON.stringify(process.env.EXPO_PUBLIC_DEBUG_NAV),
  );
}
