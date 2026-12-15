const IGNORED_ORIGINS = new Set(['/', '/login', '/signup', '/register', '/verify-email']);

export type StudioWebPosition = { index: number; overlay: boolean };

let origin: string | null = null;
let visitOpen = false;

const isStudioPath = (pathname: string) => pathname === '/studio' || pathname.startsWith('/studio/');

export function noteStudioPathChange(
  previous: string | null,
  next: string,
  focusedTab: string | null,
): void {
  if (!isStudioPath(next)) {
    if (focusedTab !== 'studio') visitOpen = false;
    return;
  }
  if (visitOpen) return;
  visitOpen = true;
  origin = previous && !IGNORED_ORIGINS.has(previous) ? previous : null;
}

export function readStudioOrigin(): string | null {
  return origin;
}

export function clearStudioOrigin(): void {
  origin = null;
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
  canGoBack: boolean,
): StudioBackStep {
  if (!canGoBack) return 'leave';
  return position.overlay || position.index > visitBase ? 'page' : 'leave';
}
