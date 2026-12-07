import {
  perfAnnotate,
  perfBeginFlowIfNew,
  perfMark,
  perfNote,
  perfRecordIndicatorVisible,
  type PerfChannel,
  type PerfStage,
} from '@/src/perf/wiezPerf';

const STAGE_MAP: Record<string, PerfStage> = {
  route_call: 'navigation_initiated',
  route_call_start: 'navigation_initiated',
  path_changed: 'transition_begin',
  screen_mounted: 'screen_mount',
  stale_ui_rendered: 'first_meaningful_render',
  data_ready: 'data_usable',
  usable_ui: 'data_usable',
};

const TAP_STAGES = new Set(['tap_start', 'tap_press_in']);

function channelFor(stage: string): PerfChannel {
  if (stage.startsWith('cache_') || stage.includes('prefetch')) return 'CACHE';
  if (stage.includes('request') || stage.includes('refresh')) return 'API';
  if (
    stage.includes('visible') ||
    stage.includes('render') ||
    stage.includes('skeleton')
  ) {
    return 'RENDER';
  }
  if (stage.includes('screen') || stage.includes('sheet')) return 'SCREEN';
  return 'NAV';
}

export function bridgeNavPerfStage(stage: string, flow: string): void {
  try {
    if (TAP_STAGES.has(stage)) {
      perfBeginFlowIfNew(flow);
      return;
    }

    const mapped = STAGE_MAP[stage];
    if (mapped) {
      perfMark(mapped, { detail: stage });
      return;
    }

    if (stage === 'active_indicator_visible') {
      perfRecordIndicatorVisible();
      perfNote('NAV', stage);
      return;
    }

    if (stage === 'cache_hit' || stage === 'cache_miss') {
      perfMark('cache_lookup_begin', { detail: stage });
      perfMark('cache_result', { detail: stage });
      perfAnnotate(stage);
      return;
    }

    perfNote(channelFor(stage), stage);
  } catch {
    // Swallowed on purpose — see above.
  }
}
