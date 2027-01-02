import AsyncStorage from '@react-native-async-storage/async-storage';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';

import { clearBrandApiSessionCaches } from '@/src/api/BrandApi';
import { env } from '@/src/config/env';
import { setApiAuthToken, setApiRefreshToken } from '@/src/api/httpClient';
import { clearCoalescedRequests } from '@/src/api/coalesceRequest';
import { invalidateGetDedupe } from '@/src/api/httpClient';
import { clearCachedMarketFeed } from '@/src/features/feed/api/feedApi';
import { clearAllPendingMobileCheckouts } from '@/src/features/checkout/mobileCheckoutPending';
import {
  clearDesignEditorBackgroundTasks,
  DESIGN_EDITOR_BACKGROUND_TASKS_STORAGE_KEY,
} from '@/src/features/design-editor/designEditorBackgroundTasks';
import { clearDesignDraftSessionTokens, DESIGN_DRAFT_SESSION_STORAGE_PREFIX } from '@/src/features/design-editor/designDraftSessionStore';
import { PERSISTED_FEED_CACHE_PREFIX } from '@/src/features/feed/utils/feedKeys';
import { PATCH_STORE_STORAGE_PREFIX, resetPatchStore } from '@/src/features/patches/patchStore';
import { clearResolvedImageUriCache } from '@/src/hooks/useResolvedImageUri';
import { clearAppBadge } from '@/src/notifications/appBadge';
import { deactivateRegisteredPushTokenForLogout } from '@/src/notifications/pushTokenRegistration';
import { queryClient as defaultQueryClient } from '@/src/query/queryClient';
import {
  purgeMobilePersistedQueryCache,
  WIEZ_QUERY_CACHE_STORAGE_KEY,
} from '@/src/query/queryPersistor';
import { queryKeys, PRIVATE_QUERY_ROOTS } from '@/src/query/queryKeys';
import { clearMessagingRealtimeSession } from '@/src/realtime/messaging';
import { clearNotificationRealtimeSession } from '@/src/realtime/notifications';
import { resetCustomOrdersAvailability } from '@/src/api/BuyerOrdersApi';
import { clearRouteSnapshot } from '@/src/navigation/routeRestoration';
import { clearMobileMarketSignalQueue } from '@/src/services/marketSignals';
import { clearWarmScreenStateCache } from '@/src/state/screenWarmState';
import { clearPersistentScreenCache } from '@/src/state/persistentScreenCache';
import { clearShopperProfileWarmups } from '@/src/profile/shopperProfileWarmup';
import { removeAccessToken, removeCachedAuthUser, removeRefreshToken } from '@/src/storage/secureStorage';

export const ACTIVE_BRAND_STORAGE_KEY = 'wiez.activeBrandId';
const PENDING_BAG_ACTION_STORAGE_KEY = 'wiez.pendingBagAction.v1';

export function isMobilePrivateSessionQueryKey(queryKey: QueryKey) {
  const [root, scope] = queryKey;
  if (typeof root !== 'string') return false;
  if (root === 'media') return scope === 'signedUrl';
  return PRIVATE_QUERY_ROOTS.has(root);
}

export function clearMobilePrivateQueryCache(client: QueryClient = defaultQueryClient) {
  void client.cancelQueries({ predicate: (query) => isMobilePrivateSessionQueryKey(query.queryKey) });
  client.removeQueries({ predicate: (query) => isMobilePrivateSessionQueryKey(query.queryKey) });
  client.removeQueries({ queryKey: queryKeys.auth.profile(), exact: true });
  client.removeQueries({ queryKey: queryKeys.notifications.unreadCount(), exact: true });
  client.removeQueries({ queryKey: queryKeys.messaging.unreadCount(), exact: true });
}

export async function clearMobilePrivateAsyncStorage() {
  const routeClear=clearRouteSnapshot(); // ordered with background snapshot writes
  try {
    const keys = await AsyncStorage.getAllKeys();
    const privateKeys = keys.filter(
      (key) =>
        key === WIEZ_QUERY_CACHE_STORAGE_KEY ||
        key === DESIGN_EDITOR_BACKGROUND_TASKS_STORAGE_KEY ||
        key.startsWith(PERSISTED_FEED_CACHE_PREFIX) ||
        key.startsWith(DESIGN_DRAFT_SESSION_STORAGE_PREFIX) ||
        key.startsWith(PATCH_STORE_STORAGE_PREFIX) ||
        key === env.userStorageKey,
    );

    if (privateKeys.length > 0) {
      await AsyncStorage.multiRemove(privateKeys);
    }
  } catch {
    // AsyncStorage cleanup must not block logout.
  } finally { await routeClear; }
}

/**
 * `pushAccountToken` is the access token of the account signing out, captured
 * before the session is cleared below. Push deactivation runs after that and
 * is sent as this account; without it the request carried no credentials, was
 * refused, and the phone kept receiving the previous account's notifications.
 */
export async function clearMobilePrivateSessionState({
  client = defaultQueryClient,
  deactivatePushToken = true,
  pushAccountToken = null,
  preserveGuestRunwayCheckpoint = false,
}: {
  client?: QueryClient;
  deactivatePushToken?: boolean;
  pushAccountToken?: string | null;
  /** Only true after SecureStore positively reports no access AND refresh token at cold bootstrap. */
  preserveGuestRunwayCheckpoint?: boolean;
} = {}) {
  // Coalesced reads are per-account; none may survive into the next user.
  clearCoalescedRequests();
  /*
    The transport-level GET dedupe is keyed on URL and params only, which is
    right within one identity and wrong across two — `/messaging/inbox` is the
    same URL for everybody. Signing out must drop it, or the next account can be
    served the previous one's reads from the settle window.
  */
  invalidateGetDedupe();
  setApiAuthToken(null);
  setApiRefreshToken(null);
  clearMobilePrivateQueryCache(client);
  clearNotificationRealtimeSession();
  clearMessagingRealtimeSession();
  clearBrandApiSessionCaches();
  clearWarmScreenStateCache();
  clearShopperProfileWarmups();
  resetPatchStore();
  clearResolvedImageUriCache();
  clearDesignEditorBackgroundTasks();
  clearDesignDraftSessionTokens();
  // "This account type has no custom orders" is a per-account verdict, so it
  // must not survive into the next sign-in (brand → buyer would stay suppressed).
  resetCustomOrdersAvailability();

  await Promise.allSettled([
    // The UI is already private before this network best-effort begins. Waiting
    // for token deactivation here made sign-out feel frozen on slow networks.
    deactivatePushToken
      ? deactivateRegisteredPushTokenForLogout({ asAccount: pushAccountToken }).catch(
          () => undefined,
        )
      : Promise.resolve(),
    // The on-disk half of the warm cache. One account's profile snapshot must
    // never greet the next person to sign in on this device.
    clearPersistentScreenCache(),
    clearAppBadge(),
    removeAccessToken(),
    removeRefreshToken(),
    SecureStore.deleteItemAsync(ACTIVE_BRAND_STORAGE_KEY),
    SecureStore.deleteItemAsync(PENDING_BAG_ACTION_STORAGE_KEY),
    clearAllPendingMobileCheckouts(),
    removeCachedAuthUser(),
    purgeMobilePersistedQueryCache(),
    clearCachedMarketFeed(preserveGuestRunwayCheckpoint && !deactivatePushToken && !pushAccountToken),
    clearMobileMarketSignalQueue(),
    clearMobilePrivateAsyncStorage(),
  ]);
}
