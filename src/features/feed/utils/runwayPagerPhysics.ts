export type RunwayAxis = 'vertical' | 'horizontal';
export type RunwayAxisDecision = 'wait' | 'claim' | 'fail';

export function classifyRunwayAxis(axis: RunwayAxis, dx: number, dy: number): RunwayAxisDecision {
  'worklet';
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  if (Math.max(x,y) < 8) return 'wait';
  if (x > y * 1.18) return axis === 'horizontal' ? 'claim' : 'fail';
  if (y > x * 1.18) return axis === 'vertical' ? 'claim' : 'fail';
  if (Math.max(x,y) >= 22) return axis === 'vertical' ? 'claim' : 'fail';
  return 'wait';
}

export function runwayPagerAnchor(offset: number, pageSize: number, count: number): number {
  'worklet';
  if (!(pageSize > 0) || count < 1 || !Number.isFinite(offset)) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(offset / pageSize)));
}

export function boundedRunwayDragOffset(anchor: number, proposed: number, pageSize: number, count: number) {
  'worklet';
  if (!(pageSize > 0) || count < 1) return 0;
  const first = Math.max(0, anchor - 1) * pageSize;
  const last = Math.min(count - 1, anchor + 1) * pageSize;
  return Math.max(first, Math.min(last, proposed));
}

// A decisive release can arrive before the last native onUpdate. Use the
// actual complete vertical touch path (including activation threshold) for
// target selection; the display still animates from its current offset.
export function runwayVerticalReleaseDelta(anchor: number, startOffset: number, finalTranslation: number, pageSize: number): number {
  'worklet';
  return startOffset - anchor * pageSize - finalTranslation;
}

export function runwaySnapTarget(anchor: number, delta: number, velocity: number, pageSize: number, count: number, multiPage = false): number {
  'worklet';
  if (!(pageSize > 0) || count < 1 || !Number.isFinite(delta)) return anchor;
  const distance = Math.abs(delta);
  const direction = delta < 0 ? -1 : 1;
  const speed = Number.isFinite(velocity) ? velocity * direction : 0;
  const committed = distance >= pageSize * 0.26 && speed > -550;
  const flick = distance >= Math.min(24, pageSize * 0.07) && speed >= 520;
  // Touch drag remains spatially bounded to one loaded neighbour, even for a
  // fast gesture. Only an intentional long, fast vertical release may traverse
  // the second already-windowed page. Never generate random/skipped identities.
  const fastFling = multiPage && distance >= pageSize * 0.18 && speed >= Math.max(1500, pageSize * 2.2);
  return Math.max(0, Math.min(count - 1, anchor + (committed || flick ? direction * (fastFling ? 2 : 1) : 0)));
}

export function runwaySnapDuration(distance: number, velocity: number, pageSize: number, reduceMotion: boolean, multiPage = false) {
  'worklet';
  if (distance < 0.5 || !(pageSize > 0)) return 0;
  if (reduceMotion) return 100;
  const proportion = Math.min(multiPage ? 2 : 1, distance / pageSize);
  const speedFactor = Math.min(55, Math.abs(Number.isFinite(velocity) ? velocity : 0) / 28);
  return Math.round(Math.min(proportion > 1 ? 430 : 320, Math.max(150, 190 + 120 * proportion - speedFactor)));
}

export function shouldRefreshRunway(anchor: number, translation: number, velocity: number, pageSize: number) {
  'worklet';
  return anchor === 0 && translation > 0 &&
    (translation >= Math.max(64, Math.min(110, pageSize * 0.14)) ||
      (translation >= 42 && velocity >= 650));
}

export function shouldMountRunwayAngle(index: number, activeIndex: number, activePage: boolean) {
  return activePage ? Math.abs(index - activeIndex) <= 1 : index === activeIndex;
}
