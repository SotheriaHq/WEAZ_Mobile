
export const RUNWAY_PAGE_SCRIM_MAX_OPACITY = 0;

export const SCRIM_MIDPOINT_RATIO = 0.72;

export const SCRIM_INCOMING_RATIO = 0.5;

export const RUNWAY_PAGE_SCALE_MIN = 1;

export const CHROME_FADE_END_RATIO = 0.45;

const MIN_PAGE_HEIGHT = 1;

export type TransitCurve = {
  inputRange: number[];
  outputRange: number[];
};

function normalisePageHeight(pageHeight: number): number {
  return Number.isFinite(pageHeight) && pageHeight > MIN_PAGE_HEIGHT ? pageHeight : MIN_PAGE_HEIGHT;
}

function pageOffsetFor(pageIndex: number, pageHeight: number): number {
  const safeIndex = Number.isFinite(pageIndex) ? pageIndex : 0;
  return safeIndex * pageHeight;
}

export function buildScrimCurve(pageIndex: number, pageHeight: number): TransitCurve {
  const height = normalisePageHeight(pageHeight);
  const offset = pageOffsetFor(pageIndex, height);
  const half = height / 2;
  const leavingPeak = RUNWAY_PAGE_SCRIM_MAX_OPACITY;
  const leavingMid = leavingPeak * SCRIM_MIDPOINT_RATIO;
  const arrivingPeak = leavingPeak * SCRIM_INCOMING_RATIO;
  const arrivingMid = leavingMid * SCRIM_INCOMING_RATIO;
  return {
    inputRange: [offset - height, offset - half, offset, offset + half, offset + height],
    outputRange: [arrivingPeak, arrivingMid, 0, leavingMid, leavingPeak],
  };
}

export function buildScaleCurve(pageIndex: number, pageHeight: number, enabled: boolean): TransitCurve {
  const height = normalisePageHeight(pageHeight);
  const offset = pageOffsetFor(pageIndex, height);
  const min = enabled ? RUNWAY_PAGE_SCALE_MIN : 1;
  return {
    inputRange: [offset - height, offset, offset + height],
    outputRange: [min, 1, min],
  };
}

export function buildChromeCurve(pageIndex: number, pageHeight: number): TransitCurve {
  const height = normalisePageHeight(pageHeight);
  const offset = pageOffsetFor(pageIndex, height);
  const end = Math.max(MIN_PAGE_HEIGHT / 2, height * CHROME_FADE_END_RATIO);
  return {
    inputRange: [offset - end, offset, offset + end],
    outputRange: [0, 1, 0],
  };
}

export function evaluateCurve(curve: TransitCurve, scrollOffset: number): number {
  const { inputRange, outputRange } = curve;
  if (scrollOffset <= inputRange[0]) return outputRange[0];
  const last = inputRange.length - 1;
  if (scrollOffset >= inputRange[last]) return outputRange[last];

  for (let i = 1; i <= last; i += 1) {
    if (scrollOffset > inputRange[i]) continue;
    const spanStart = inputRange[i - 1];
    const spanEnd = inputRange[i];
    const progress = (scrollOffset - spanStart) / (spanEnd - spanStart);
    return outputRange[i - 1] + progress * (outputRange[i] - outputRange[i - 1]);
  }
  return outputRange[last];
}
