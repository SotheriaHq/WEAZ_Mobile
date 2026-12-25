import AsyncStorage from '@react-native-async-storage/async-storage';

export const STUDIO_WARM_RECENT_MS = 14 * 24 * 60 * 60 * 1000;
export const STUDIO_WARM_DELAY_MS = 1_200;
/** Writes are throttled: one timestamp an hour is plenty for a two-week window. */
const MARK_THROTTLE_MS = 60 * 60 * 1000;

const keyFor = (userId: string) => `wiez.studio.lastOpenedAt.v1:${userId}`;
const lastMarkedAt = new Map<string, number>();

export function isRecentStudioOpen(raw: string | null | undefined, now: number): boolean {
  if (!raw) return false;
  const openedAt = Number(raw);
  if (!Number.isFinite(openedAt) || openedAt <= 0) return false;
  // A clock moved backwards still counts as recent rather than never.
  return now - openedAt <= STUDIO_WARM_RECENT_MS;
}

export type StudioWarmInputs = {
  authenticated: boolean;
  isBrand: boolean;
  hasBrandWorkspace: boolean;
  storeSetupComplete: boolean | null;
  pathname: string;
  alreadyWarmed: boolean;
  runwayReady?: boolean;
};

export const STUDIO_WARM_SURFACES: ReadonlySet<string> = new Set(['/catalog', '/', '/(tabs)']);

export function shouldConsiderStudioWarm(inputs: StudioWarmInputs): boolean {
  return (
    inputs.authenticated &&
    inputs.isBrand &&
    inputs.hasBrandWorkspace &&
    inputs.storeSetupComplete === true &&
    STUDIO_WARM_SURFACES.has(inputs.pathname) &&
    (inputs.pathname === '/catalog' || inputs.runwayReady === true) &&
    !inputs.alreadyWarmed
  );
}

export async function markStudioOpened(userId: string | null | undefined, now = Date.now()): Promise<void> {
  if (!userId) return;
  const previous = lastMarkedAt.get(userId) ?? 0;
  if (now - previous < MARK_THROTTLE_MS) return;
  lastMarkedAt.set(userId, now);
  try {
    await AsyncStorage.setItem(keyFor(userId), String(now));
  } catch {
    // A missed mark only costs one cold entry later.
  }
}

export async function wasStudioOpenedRecently(
  userId: string | null | undefined,
  now = Date.now(),
): Promise<boolean> {
  if (!userId) return false;
  try {
    return isRecentStudioOpen(await AsyncStorage.getItem(keyFor(userId)), now);
  } catch {
    return false;
  }
}
