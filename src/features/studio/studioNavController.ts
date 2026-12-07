import type { StudioRouteKey, StudioRouteParams } from '@/src/features/studio/studioRoutes';

type StudioInPlaceHandler = (
  routeKey: StudioRouteKey,
  params?: StudioRouteParams,
) => boolean;

let handler: StudioInPlaceHandler | null = null;

export function registerStudioInPlaceHandler(next: StudioInPlaceHandler | null): void {
  handler = next;
}

export function requestStudioInPlaceNav(
  routeKey: StudioRouteKey,
  params?: StudioRouteParams,
): boolean {
  if (!handler) return false;
  return handler(routeKey, params);
}

export function isStudioInPlaceNavReady(): boolean {
  return handler != null;
}
