import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/src/auth/AuthContext';
import { getActiveBrandId, isBrandAccount } from '@/src/auth/brandAccess';
import { captureStoreSetupScope, isCurrentStoreSetupScope, storeSetupStatusOptions } from '@/src/features/studio/storeSetupStatusQuery';
import { isSessionReadDenied } from '@/src/query/warmReadPolicy';

export type StoreSetupStatus = {
  /**
   * `true` — the store wizard is finished and published.
   * `false` — the brand still has setup to do.
   * `null` — not known yet (first fetch in flight, or the request failed).
   *
   * Callers must treat `null` as "don't know", never as "not set up": the
   * native counterpart of the lesson recorded in web's `useStoreSetupStatus`,
   * where a single failed `/store/status` call presented a fully published
   * brand with a dead Studio.
   */
  isSetupComplete: boolean | null;
  isLoading: boolean;
  isError: boolean;
  retry: () => void;
};

/**
 * Whether the signed-in brand has COMPLETED store setup. Non-brand accounts get
 * `true` (nothing here restricts them). This is the signal that decides whether
 * a brand is offered "Store" or "Set up store", and whether the Studio WebView
 * may open a trading route at all.
 */
export function useStoreSetupStatus(): StoreSetupStatus {
  const { user, status, sessionSettled } = useAuth();
  const isBrand = isBrandAccount(user);
  const scope = captureStoreSetupScope(user?.id, getActiveBrandId(user));
  const enabled = status === 'authenticated' && sessionSettled && isBrand && isCurrentStoreSetupScope(scope);
  const query = useQuery({ ...storeSetupStatusOptions(scope), enabled,
    select: data => isCurrentStoreSetupScope(scope) && (!scope.brandId || data.brandId===scope.brandId) ? data : undefined,
  });
  if (!enabled) {
    return { isSetupComplete: isBrand ? null : true, isLoading: false, isError: false,
      retry: () => undefined };
  }
  const denied = isSessionReadDenied(query.error);
  return {
    isSetupComplete: query.data && !denied ? query.data.isSetupComplete : null,
    isLoading: query.isPending && !denied,
    isError: query.isError || (!query.isPending && !query.data),
    retry: () => { if(isCurrentStoreSetupScope(scope))void query.refetch(); },
  };
}

export default useStoreSetupStatus;
