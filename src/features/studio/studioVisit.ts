const IGNORED_ORIGINS = new Set(['/login', '/signup', '/register', '/verify-email']);

export type StudioWebPosition = { index: number; overlay: boolean };

let origin: string | null = null;
let visitOpen = false;
let ownerScope: string | null = null;

const isStudioPath = (pathname: string) => pathname === '/studio' || pathname.startsWith('/studio/');

export function noteStudioPathChange(
  previous: string | null,
  next: string,
  focusedTab: string | null,
  scope?: string | null,
): void {
  if (scope !== undefined && scope !== ownerScope) {
    ownerScope = scope; origin = null; visitOpen = false;
  }
  if (!isStudioPath(next)) {
    if (focusedTab !== 'studio') visitOpen = false;
    return;
  }
  if (visitOpen) return;
  visitOpen = true;
  origin = previous && !isStudioPath(previous) && !IGNORED_ORIGINS.has(previous) ? previous : null;
}

export function readStudioOrigin(): string | null {
  return origin;
}

export function clearStudioOrigin(): void {
  origin = null;
  visitOpen = false;
}

export function readStudioWebPosition(message: { idx?: unknown; overlay?: unknown }): StudioWebPosition | null {
  return typeof message.idx === 'number' && Number.isFinite(message.idx)
    ? { index: message.idx, overlay: message.overlay === true }
    : null;
}

export type StudioBackStep = 'page' | 'leave';

export function resolveStudioBackStep(
  position: StudioWebPosition,
  visitBase: number,
  _nativeCanGoBack: boolean,
): StudioBackStep {
  // React Router history is same-document history. Android WebView canGoBack
  // is a lagging native navigation flag, not proof that this SPA has no Back.
  return position.overlay || position.index > visitBase ? 'page' : 'leave';
}

export type StudioObservedRoute = {path:string; index:number|null};
export const STUDIO_BACK_ACK_TIMEOUT_MS = 1_200;

/** A bounded per-document logical trail is only a fallback for confirmed
 * transitions where browsers report no index or replace the current entry. */
export function observeStudioRoute(
  routes: readonly StudioObservedRoute[], path: string,
  position: StudioWebPosition|null, record: boolean, backing: boolean,
): StudioObservedRoute[] {
  const index=position?.index ?? null;
  const next={path,index};
  const current=routes[routes.length-1];
  if (!current) return [next];
  if (current.path===path) return [...routes.slice(0,-1),next];
  if (backing || (index!==null && current.index!==null && index<current.index)) {
    let prior=-1;
    for(let i=routes.length-2;i>=0;i--){const route=routes[i];if(route.path===path && (index===null || route.index===null || route.index===index || backing)){prior=i;break;}}
    return prior>=0 ? [...routes.slice(0,prior),next] : [next];
  }
  if (record || (index!==null && current.index!==null && index>current.index)) return [...routes,next].slice(-32);
  return [...routes.slice(0,-1),next];
}

export function studioObservedBackPath(routes: readonly StudioObservedRoute[]): string|null {
  return routes.length>1 ? routes[routes.length-2].path : null;
}

export function studioBackAnswered(before:{path:string|null;position:StudioWebPosition|null},path:string|null,position:StudioWebPosition|null):boolean {
  return Boolean(path && path!==before.path) || Boolean(position && before.position &&
    (position.index!==before.position.index || position.overlay!==before.position.overlay));
}
