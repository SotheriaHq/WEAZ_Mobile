const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');
const sessionCleanupPath = path.join(repoRoot, 'src', 'auth', 'sessionCleanup.ts');
const authContextPath = path.join(repoRoot, 'src', 'auth', 'AuthContext.tsx');
const feedApiPath = path.join(repoRoot, 'src', 'features', 'feed', 'api', 'feedApi.ts');
const feedKeysPath = path.join(repoRoot, 'src', 'features', 'feed', 'utils', 'feedKeys.ts');
const imageUriPath = path.join(repoRoot, 'src', 'hooks', 'useResolvedImageUri.ts');
const notificationRealtimePath = path.join(repoRoot, 'src', 'realtime', 'notifications.ts');
const messagingRealtimePath = path.join(repoRoot, 'src', 'realtime', 'messaging.ts');
const secureStoragePath = path.join(repoRoot, 'src', 'storage', 'secureStorage.ts');

function compile(filePath) {
  return ts.transpileModule(fs.readFileSync(filePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      jsx: ts.JsxEmit.React,
    },
    fileName: filePath,
  }).outputText;
}

const DESIGN_DRAFT_SESSION_PREFIX = 'wiez.private.designDraftSession.';

function loadSessionCleanup(options = {}) {
  const calls = {
    setAuthToken: [],
    setRefreshToken: [],
    secureDelete: [],
    removeAccessToken: 0,
    removeRefreshToken: 0,
    removeCachedAuthUser: 0,
    purgePersistedQueryCache: 0,
    clearFeedCache: 0,
    preserveGuest: [],
    clearBrandApi: 0,
    clearImageUri: 0,
    clearMessagingRealtime: 0,
    clearNotificationRealtime: 0,
    clearCoalescedRequests: 0,
    invalidateGetDedupe: 0,
    clearMarketSignalQueue: 0,
    clearDesignEditorBackgroundTasks: 0,
    clearWarmScreenStateCache: 0,
    clearShopperProfileWarmups: 0,
    clearPersistentScreenCache: 0,
    resetCustomOrdersAvailability: 0,
    deactivatePushToken: 0,
    clearAppBadge: 0,
    asyncStorageGetAllKeys: 0,
    asyncStorageMultiRemove: [],
    queryCancel: [],
    queryRemove: [],
  };

  const asyncStorageKeys = [
    'WIEZ_QUERY_CACHE_V1',
    'wiez.feed.market:api:user-1:all',
    'WIEZ_USER',
    'public.catalog.cache',
  ];

  const client = options.client ?? {
    cancelQueries: (arg) => calls.queryCancel.push(arg),
    removeQueries: (arg) => calls.queryRemove.push(arg),
  };

  const module = { exports: {} };
  const sandbox = {
    module,
    exports: module.exports,
    require: (request) => {
      if (request === '@react-native-async-storage/async-storage') {
        return {
          __esModule: true,
          default: {
            getAllKeys: async () => {
              calls.asyncStorageGetAllKeys += 1;
              return asyncStorageKeys;
            },
            multiRemove: async (keys) => {
              calls.asyncStorageMultiRemove.push(keys);
            },
          },
        };
      }
      if (request === 'expo-secure-store') {
        return {
          deleteItemAsync: async (key) => {
            calls.secureDelete.push(key);
          },
        };
      }
      if (request === '@/src/api/BrandApi') {
        return { clearBrandApiSessionCaches: () => calls.clearBrandApi++ };
      }
      if (request === '@/src/api/httpClient') {
        return {
          setApiAuthToken: (value) => calls.setAuthToken.push(value),
          setApiRefreshToken: (value) => calls.setRefreshToken.push(value),
          invalidateGetDedupe: () => calls.invalidateGetDedupe++,
        };
      }
      if (request === '@/src/api/coalesceRequest') {
        return { clearCoalescedRequests: () => calls.clearCoalescedRequests++ };
      }
      if (request === '@/src/features/design-editor/designDraftSessionStore') {
        // Real prefix, not a placeholder: cleanup matches AsyncStorage keys by
        // it, so a rename on either side must fail here rather than quietly
        // leave the previous account's in-progress drafts on the device.
        return { DESIGN_DRAFT_SESSION_STORAGE_PREFIX: DESIGN_DRAFT_SESSION_PREFIX,clearDesignDraftSessionTokens:()=>{} };
      }
      if (request === '@/src/config/env') {
        return {
          env: {
            userStorageKey: 'WIEZ_USER',
            tokenStorageKey: 'WIEZ_ACCESS_TOKEN',
            refreshTokenStorageKey: 'WIEZ_REFRESH_TOKEN',
          },
        };
      }
      if (request === '@/src/features/feed/api/feedApi') {
        return { clearCachedMarketFeed: async preserve => { calls.clearFeedCache++;calls.preserveGuest.push(preserve); } };
      }
      if (request === '@/src/features/design-editor/designEditorBackgroundTasks') {
        return {
          clearDesignEditorBackgroundTasks: async () => calls.clearDesignEditorBackgroundTasks++,
          DESIGN_EDITOR_BACKGROUND_TASKS_STORAGE_KEY: 'wiez.designEditor.backgroundTasks.v1',
        };
      }
      if (request === '@/src/features/feed/utils/feedKeys') {
        return { PERSISTED_FEED_CACHE_PREFIX: 'wiez.feed.' };
      }
      if (request === '@/src/features/checkout/mobileCheckoutPending') {
        return { clearAllPendingMobileCheckouts: async()=>calls.secureDelete.push('wiez.mobileCheckout.pending.v1') };
      }
      if (request === '@/src/features/patches/patchStore') {
        return { PATCH_STORE_STORAGE_PREFIX:'wiez.patches.v1:',resetPatchStore:()=>{} };
      }
      if (request === '@/src/navigation/routeRestoration') {
        return {clearRouteSnapshot:async()=>{}};
      }
      if (request === '@/src/hooks/useResolvedImageUri') {
        return { clearResolvedImageUriCache: () => calls.clearImageUri++ };
      }
      if (request === '@/src/notifications/appBadge') {
        return { clearAppBadge: async () => calls.clearAppBadge++ };
      }
      if (request === '@/src/notifications/pushTokenRegistration') {
        return {
          deactivateRegisteredPushTokenForLogout: async () => {
            calls.deactivatePushToken += 1;
            throw new Error('network failed');
          },
        };
      }
      if (request === '@/src/query/queryClient') {
        return { queryClient: client };
      }
      if (request === '@/src/query/queryPersistor') {
        return {
          purgeMobilePersistedQueryCache: async () => calls.purgePersistedQueryCache++,
          // Same `threadly.* -> wiez.*` rename: the export the mock published no
          // longer matched the one sessionCleanup imports, so the constant read
          // as `undefined` and the persisted query cache silently stopped being
          // matched for removal on logout — in the test only, but that is
          // exactly the regression this contract exists to catch.
          WIEZ_QUERY_CACHE_STORAGE_KEY: 'WIEZ_QUERY_CACHE_V1',
        };
      }
      if (request === '@/src/query/queryKeys') {
        return {
          queryKeys: {
            auth: { profile: () => ['auth', 'profile'] },
            notifications: { unreadCount: () => ['notifications', 'unreadCount'] },
            messaging: { unreadCount: () => ['messaging', 'unreadCount'] },
          },
          PRIVATE_QUERY_ROOTS: new Set([
            'auth',
            'brand',
            'design',
            'designs',
            'store',
            'saved',
            'notifications',
            'messaging',
            'reviews',
            'orders',
            'brandStaff',
          ]),
        };
      }
      if (request === '@/src/realtime/messaging') {
        return { clearMessagingRealtimeSession: () => calls.clearMessagingRealtime++ };
      }
      if (request === '@/src/realtime/notifications') {
        return { clearNotificationRealtimeSession: () => calls.clearNotificationRealtime++ };
      }
      if (request === '@/src/api/BuyerOrdersApi') {
        return { resetCustomOrdersAvailability: () => calls.resetCustomOrdersAvailability++ };
      }
      if (request === '@/src/services/marketSignals') {
        return { clearMobileMarketSignalQueue: async () => calls.clearMarketSignalQueue++ };
      }
      if (request === '@/src/state/screenWarmState') {
        return { clearWarmScreenStateCache: () => calls.clearWarmScreenStateCache++ };
      }
      if (request === '@/src/profile/shopperProfileWarmup') {
        return { clearShopperProfileWarmups: () => calls.clearShopperProfileWarmups++ };
      }
      if (request === '@/src/state/persistentScreenCache') {
        return {
          clearPersistentScreenCache: async () => {
            calls.clearPersistentScreenCache++;
          },
        };
      }
      if (request === '@/src/storage/secureStorage') {
        return {
          removeAccessToken: async () => calls.removeAccessToken++,
          removeRefreshToken: async () => calls.removeRefreshToken++,
          removeCachedAuthUser: async () => calls.removeCachedAuthUser++,
        };
      }
      return require(request);
    },
    console,
    Promise,
    Set,
  };

  vm.runInNewContext(compile(sessionCleanupPath), sandbox, { filename: sessionCleanupPath });
  return { exports: module.exports, calls, client };
}

async function main() {
  const { exports: cleanup, calls } = loadSessionCleanup();

  assert.equal(cleanup.isMobilePrivateSessionQueryKey(['auth', 'profile']), true);
  assert.equal(cleanup.isMobilePrivateSessionQueryKey(['media', 'signedUrl', 'file-1']), true);
  assert.equal(cleanup.isMobilePrivateSessionQueryKey(['media', 'publicUrl', 'file-1']), false);
  assert.equal(cleanup.isMobilePrivateSessionQueryKey(['config', 'uploadLimits']), false);

  await assert.doesNotReject(() => cleanup.clearMobilePrivateSessionState());

  assert.deepEqual(calls.setAuthToken, [null]);
  assert.deepEqual(calls.setRefreshToken, [null]);
  assert.equal(calls.deactivatePushToken, 1, 'logout should try push-token deactivation');
  assert.equal(calls.clearAppBadge, 1, 'logout should clear the app icon badge');
  assert.equal(calls.removeAccessToken, 1, 'logout should remove SecureStore access token');
  assert.equal(calls.removeRefreshToken, 1, 'logout should remove SecureStore refresh token');
  assert.equal(calls.removeCachedAuthUser, 1, 'logout should remove the token-bound cached user');
  // These two keys are declared inside sessionCleanup.ts itself rather than
  // mocked above, so they carry the real values. Both were renamed
  // `threadly.*` -> `wiez.*` in the source without the assertions following,
  // and this script has been failing on the rename ever since.
  assert.ok(calls.secureDelete.includes(cleanup.ACTIVE_BRAND_STORAGE_KEY), 'logout should clear active brand');
  assert.equal(cleanup.ACTIVE_BRAND_STORAGE_KEY, 'wiez.activeBrandId');
  assert.ok(calls.secureDelete.includes('wiez.pendingBagAction.v1'), 'logout should clear pending bag action');
  assert.ok(calls.secureDelete.includes('wiez.mobileCheckout.pending.v1'), 'logout should clear pending mobile checkout');
  assert.ok(!calls.secureDelete.includes('WIEZ_USER'), 'stored user cleanup should use the shared storage helper');
  assert.equal(calls.purgePersistedQueryCache, 1, 'logout should purge persisted React Query cache');
  assert.equal(calls.clearFeedCache, 1, 'logout should clear feed cache');
  assert.deepEqual(calls.preserveGuest,[false]);
  assert.equal(calls.clearBrandApi, 1, 'logout should clear signed URL/brand API caches');
  assert.equal(calls.clearImageUri, 1, 'logout should clear resolved image URI cache');
  assert.equal(
    calls.clearCoalescedRequests,
    1,
    'logout should drop in-flight coalesced reads (they are per-account)',
  );
  assert.equal(
    calls.invalidateGetDedupe,
    1,
    'logout should flush the GET dedupe window; it is keyed on URL+params, not identity',
  );
  assert.equal(calls.clearMessagingRealtime, 1, 'logout should disconnect messaging realtime');
  assert.equal(calls.clearNotificationRealtime, 1, 'logout should disconnect notification realtime');
  assert.equal(calls.clearMarketSignalQueue, 1, 'logout should clear persisted market signal queue');
  assert.equal(calls.clearDesignEditorBackgroundTasks, 1, 'logout should clear design editor tasks');
  assert.equal(calls.clearWarmScreenStateCache, 1, 'logout should clear warm screen state');
  assert.equal(calls.clearShopperProfileWarmups, 1, 'logout should detach in-flight shopper profile warm-ups');
  // The on-disk half of that cache. A profile snapshot surviving sign-out would
  // greet the next person on this device with the previous account's content.
  assert.equal(
    calls.clearPersistentScreenCache,
    1,
    'logout should clear the persisted screen cache',
  );
  assert.equal(calls.asyncStorageGetAllKeys, 1);
  assert.deepEqual(calls.asyncStorageMultiRemove[0], [
    'WIEZ_QUERY_CACHE_V1',
    'wiez.feed.market:api:user-1:all',
    'WIEZ_USER',
  ]);
  assert.ok(calls.queryCancel.some((entry) => typeof entry.predicate === 'function'));
  assert.ok(calls.queryRemove.some((entry) => typeof entry.predicate === 'function'));

  const skipPush = loadSessionCleanup();
  await skipPush.exports.clearMobilePrivateSessionState({ deactivatePushToken: false });
  assert.equal(skipPush.calls.deactivatePushToken, 0, 'no-session bootstrap should skip push deactivation');
  assert.deepEqual(skipPush.calls.preserveGuest,[false],'skip-push alone is not credential-free cold startup');
  const guestBootstrap=loadSessionCleanup();
  await guestBootstrap.exports.clearMobilePrivateSessionState({deactivatePushToken:false,preserveGuestRunwayCheckpoint:true});
  assert.deepEqual(guestBootstrap.calls.preserveGuest,[true]);
  const signout=loadSessionCleanup();
  await signout.exports.clearMobilePrivateSessionState({preserveGuestRunwayCheckpoint:true});
  assert.deepEqual(signout.calls.preserveGuest,[false],'normal logout cannot request guest retention');

  const authContextSource = fs.readFileSync(authContextPath, 'utf8');
  // Sign-out hands over the outgoing account's token: push deactivation runs
  // after the session is cleared and must still be sent as that account.
  assert.match(
    authContextSource,
    /clearMobilePrivateSessionState\(\{\s*client:\s*queryClient,\s*pushAccountToken:\s*outgoingToken\s*\}\)/,
  );
  assert.match(authContextSource, /deactivatePushToken:\s*false/);
  assert.match(authContextSource, /if \(!stored && !storedRefresh\) \{[\s\S]*?preserveGuestRunwayCheckpoint:true/);
  assert.match(authContextSource, /getCachedAuthUser\(stored\)/);
  assert.match(authContextSource, /setLocalSessionReady\(true\)[\s\S]*await validateToken\(\)/);
  assert.doesNotMatch(authContextSource, /removeAccessToken\(\)/);
  assert.doesNotMatch(authContextSource, /removeRefreshToken\(\)/);

  const secureStorageSource = fs.readFileSync(secureStoragePath, 'utf8');
  assert.match(secureStorageSource, /snapshot\.accessToken\s*!==\s*accessToken/);
  assert.match(secureStorageSource, /version:\s*AUTH_USER_SNAPSHOT_VERSION/);

  const feedApiSource = fs.readFileSync(feedApiPath, 'utf8');
  const feedKeysSource = fs.readFileSync(feedKeysPath, 'utf8');
  assert.match(feedKeysSource, /PERSISTED_FEED_CACHE_PREFIX\s*=\s*'wiez\.feed\.'/);
  assert.match(feedApiSource, /export const clearCachedMarketFeed/);
  assert.match(feedApiSource, /memoryCache\.clear\(\)/);
  assert.match(feedApiSource, /AsyncStorage\.getAllKeys\(\)/);
  assert.match(feedApiSource, /AsyncStorage\.multiRemove\(feedKeys\)/);

  assert.match(fs.readFileSync(imageUriPath, 'utf8'), /export const clearResolvedImageUriCache/);
  assert.match(fs.readFileSync(notificationRealtimePath, 'utf8'), /export function clearNotificationRealtimeSession/);
  assert.match(fs.readFileSync(messagingRealtimePath, 'utf8'), /export function clearMessagingRealtimeSession/);

  console.log('Session cleanup contract tests passed.');
}

main();
