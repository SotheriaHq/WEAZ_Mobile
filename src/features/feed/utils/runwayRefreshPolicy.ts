export type RunwayRefreshMode = 'initial' | 'dirty' | 'pull';

export function feedSkeletonPhase(wasBlocking: boolean, blocking: boolean) {
  return blocking ? 'block' : wasBlocking ? 'fade' : 'hidden';
}

export function mergeRunwayRefreshIntent(active: RunwayRefreshMode, requested: RunwayRefreshMode): RunwayRefreshMode {
  if (active === 'pull' || requested === 'pull') return 'pull';
  if (active === 'dirty' || requested === 'dirty') return 'dirty';
  return 'initial';
}

// Keep the currently visible card and the prefix that determines its scroll offset.
export function reconcileFeedItems<T extends { id: string }>(
  previous: T[],
  incoming: T[],
  keepThroughIndex: number,
  mode: RunwayRefreshMode,
): T[] {
  if (mode === 'pull' || previous.length === 0) return incoming;
  const keepCount = Math.min(previous.length, Math.max(1, keepThroughIndex + 1));
  const head = previous.slice(0, keepCount);
  const heldIds = new Set(head.map((item) => item.id));
  return [...head, ...incoming.filter((item) => !heldIds.has(item.id))];
}
