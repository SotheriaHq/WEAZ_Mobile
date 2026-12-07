import {
  ProfileApi,
  type ComputedSizeFitProfile,
  type PatchedBrand,
  type SavedItem,
  type SizeFitProfile,
  type UserProfile,
} from '@/src/api/ProfileApi';
import { BuyerOrdersApi, type BuyerOrderSummary } from '@/src/api/BuyerOrdersApi';
import { perfEnabled, perfNote } from '@/src/perf/wiezPerf';
import { readWarmScreenState } from '@/src/state/screenWarmState';

const warmupNow: () => number = (() => {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  if (perf && typeof perf.now === 'function') return () => perf.now!();
  return () => Date.now();
})();

export type ShopperProfileWarmState = {
  profile: UserProfile | null;
  sizeFit: SizeFitProfile | null;
  computedSizeFit: ComputedSizeFitProfile | null;
  saved: SavedItem[];
  patches: PatchedBrand[];
  orders: BuyerOrderSummary[];
};

export const shopperProfileWarmStateKey = (userId: string): string => `me:v2:${userId}`;
const inFlightWarmups = new Map<string, Promise<ShopperProfileWarmState | null>>();

export function clearShopperProfileWarmups(): void {
  inFlightWarmups.clear();
}

export async function fetchShopperProfileWarmState(
  userId: string,
): Promise<ShopperProfileWarmState | null> {
  const key = shopperProfileWarmStateKey(userId);
  const cached = readWarmScreenState<ShopperProfileWarmState>(key);
  if (cached?.profile) return cached;

  const alreadyLoading = inFlightWarmups.get(key);
  if (alreadyLoading) return alreadyLoading;

  const warmup = (async (): Promise<ShopperProfileWarmState | null> => {
    perfNote('API', 'profile_fanout_began', 'requests=6');
    const fanoutStartedAt = perfEnabled() ? warmupNow() : 0;
    const settleTimes = new Map<string, number>();
    const timed = <T,>(name: string, promise: Promise<T>): Promise<T> => {
      if (!perfEnabled()) return promise;
      return promise.finally(() => {
        settleTimes.set(name, warmupNow() - fanoutStartedAt);
      });
    };

    const [profileResult, sizeFitResult, computedSizeFitResult, savedResult, patchesResult, ordersResult] = await Promise.allSettled([
      timed('getMe', ProfileApi.getMe()),
      timed('getSizeFit', ProfileApi.getSizeFit()),
      timed('getComputedSizeFit', ProfileApi.getComputedSizeFit()),
      timed('getSaved', ProfileApi.getSaved()),
      timed('getPatches', ProfileApi.getPatches(userId)),
      timed('orders', BuyerOrdersApi.list({ limit: 6 })),
    ]);

    if (perfEnabled()) {
      const ranked = [...settleTimes.entries()].sort((a, b) => b[1] - a[1]);
      const slowest = ranked[0];
      const profileOnly = settleTimes.get('getMe');
      perfNote(
        'API',
        'profile_fanout_settled',
        `totalMs=${(warmupNow() - fanoutStartedAt).toFixed(1)}` +
          ` slowest=${slowest ? `${slowest[0]}:${slowest[1].toFixed(1)}ms` : 'n/a'}` +
          ` getMe=${profileOnly === undefined ? 'n/a' : `${profileOnly.toFixed(1)}ms`}`,
      );
    }

    const profile = profileResult.status === 'fulfilled' ? profileResult.value : null;

    if (!profile) return null;

    return {
      profile,
      sizeFit: sizeFitResult.status === 'fulfilled' ? sizeFitResult.value : null,
      computedSizeFit: computedSizeFitResult.status === 'fulfilled' ? computedSizeFitResult.value : null,
      saved: savedResult.status === 'fulfilled' ? savedResult.value : [],
      patches: patchesResult.status === 'fulfilled' ? patchesResult.value : [],
      orders: ordersResult.status === 'fulfilled' ? ordersResult.value : [],
    };
  })();

  inFlightWarmups.set(key, warmup);
  try {
    return await warmup;
  } finally {
    if (inFlightWarmups.get(key) === warmup) inFlightWarmups.delete(key);
  }
}
