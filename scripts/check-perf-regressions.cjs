const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const failures = [];

const read = (relativePath) => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

const fail = (message) => failures.push(message);

const assertIncludes = (relativePath, needle, message) => {
  const content = read(relativePath);
  if (!content.includes(needle)) fail(`${relativePath}: ${message}`);
};

const assertNotMatches = (relativePath, pattern, message) => {
  const content = read(relativePath);
  if (pattern.test(content)) fail(`${relativePath}: ${message}`);
};

const assertOrder = (relativePath, firstNeedle, secondNeedle, message) => {
  const content = read(relativePath);
  const first = content.indexOf(firstNeedle);
  const second = content.indexOf(secondNeedle);
  if (first < 0 || second < 0 || first > second) fail(`${relativePath}: ${message}`);
};

const assertCacheBypassIsForceGuarded = (relativePath) => {
  const lines = read(relativePath).split(/\r?\n/);
  lines.forEach((line, index) => {
    const isBypass =
      line.includes('_cb') ||
      /Cache-Control['"]?\s*:\s*['"]no-store['"]/.test(line) ||
      /Pragma['"]?\s*:\s*['"]no-cache['"]/.test(line);
    if (!isBypass) return;

    const windowStart = Math.max(0, index - 10);
    const context = lines.slice(windowStart, index + 1).join('\n');
    if (!/forceRefresh|opts\?\.forceRefresh|args\?\.forceRefresh/.test(context)) {
      fail(`${relativePath}:${index + 1}: cache bypass must be guarded by explicit forceRefresh`);
    }
  });
};

// The policy this guards is "a STALE query must not refetch on mount" — not the
// literal `false`. A bare `false` also suppressed refetching for explicitly
// INVALIDATED queries, which silently broke every invalidateQueries call in the
// app (created content stayed invisible until a manual pull-to-refresh). The
// predicate below keeps the perf policy and restores the invalidation contract;
// both halves are asserted so neither can be dropped.
assertIncludes(
  'src/query/queryClient.ts',
  "refetchOnMount: (query) => (query.state.isInvalidated ? 'always' : false)",
  'stale queries must not refetch on mount, but invalidated ones must',
);
assertIncludes('src/query/queryClient.ts', 'refetchOnWindowFocus: false', 'query defaults must not refetch on focus');
// Constants carry the WIEZ_ prefix since the brand rename. This guard still
// named them THREADLY_*, so these two assertions had been failing on every run
// rather than protecting anything.
assertIncludes('src/query/queryClient.ts', 'staleTime: WIEZ_QUERY_STALE_TIME_MS', 'query defaults must keep shared staleTime');
assertIncludes('src/query/queryClient.ts', 'gcTime: WIEZ_QUERY_GC_TIME_MS', 'query defaults must keep shared gcTime');

assertNotMatches('src/query/queryKeys.ts', /Date\.now\(|Math\.random\(/, 'query keys must stay deterministic');
// The public-media gateway also returns short-lived bearer URLs. Neither public
// nor private capabilities may persist globally; only actor-independent references may.
const { transpileModule, ModuleKind, ScriptTarget } = require('typescript');
const queryPolicyModule = { exports: {} };
require('node:vm').runInNewContext(transpileModule(read('src/query/queryKeys.ts'), {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2020 },
}).outputText, { module: queryPolicyModule, exports: queryPolicyModule.exports });
const { isPersistableWiezQueryKey } = queryPolicyModule.exports;
for (const scope of ['publicUrl', 'signedUrl']) {
  if (isPersistableWiezQueryKey(['media', scope, 'test-file'])) fail('src/query/queryKeys.ts: media capability URLs must remain memory-only: ' + scope);
}
for (const key of [['categories'], ['measurementPoints'], ['config', 'uploadLimits'], ['tags', 'popular']]) {
  if (!isPersistableWiezQueryKey(key)) fail('src/query/queryKeys.ts: reference cache must remain persistable: ' + key.join('/'));
}

assertIncludes('src/query/QueryProvider.tsx', 'focusManager.setEventListener', 'AppState must use the TanStack focus bridge');
assertNotMatches('src/query/QueryProvider.tsx', /invalidateQueries\s*\(/, 'AppState bridge must not invalidate queries broadly');

assertOrder(
  'src/hooks/useResolvedImageUri.ts',
  'queryKeys.media.publicUrl(normalizedFileId)',
  'queryKeys.media.signedUrl(normalizedFileId)',
  'image resolution must try public URLs before private signed fallback',
);
assertIncludes('src/hooks/useResolvedImageUri.ts', 'resolvedUriMissingCache', 'invalid media IDs need miss caching');
assertIncludes('src/hooks/useResolvedImageUri.ts', 'pendingResolutions', 'media resolution needs in-flight dedupe');

assertOrder(
  'src/api/BrandApi.ts',
  'const publicUrl = await this.getPublicFileUrl(fileId, context)',
  'return this.getPrivateSignedFileUrl(fileId, context)',
  'brand media helper must remain public-first before signing',
);
assertCacheBypassIsForceGuarded('src/api/BrandApi.ts');
assertCacheBypassIsForceGuarded('src/api/DesignApi.ts');

assertIncludes('src/features/feed/api/feedApi.ts', "import AsyncStorage from '@react-native-async-storage/async-storage'", 'feed persisted cache must use non-secret storage');
assertNotMatches('src/features/feed/api/feedApi.ts', /expo-secure-store/, 'feed snapshots must not use SecureStore size-limited secret storage');
assertIncludes('src/features/feed/api/feedApi.ts', 'readCachedMarketFeed', 'feed cache read path must remain present');
assertIncludes('src/features/feed/api/feedApi.ts', 'FEED_CACHE_TTL_MS', 'feed cache TTL guard must remain present');

assertIncludes('src/hooks/useResolvedImageUri.ts', 'allowSignedFallback', 'media resolver must expose signed fallback control');
assertIncludes('src/features/feed/components/FeedImage.tsx', 'allowSignedFallback: false', 'public feed images must not fall back to signed URLs');
assertIncludes('src/features/feed/media/mediaUrlResolver.ts', 'allowSignedFallback: false', 'feed media resolver must keep public-first/no-signed policy');
assertIncludes('src/features/feed/media/mediaCache.ts', 'isUsableImageHttpUrl', 'feed prefetch must require stable direct public URLs');
// Both pager lanes now share one bounded, scope-keyed prefetch entry point.
assertIncludes('src/features/feed/components/FeedMediaCarousel.tsx', 'await prefetchFeedImage(', 'feed carousel must use the shared public-only prefetch');
assertNotMatches('src/features/feed/components/FeedMediaCarousel.tsx', /\b(?:prefetchResolvedImageAsset|resolveImageUri|getPrivateSignedFileUrl|getSignedMediaSourceUrl)\s*\(/, 'feed carousel must not bypass shared public-only prefetch');
assertIncludes('src/features/feed/media/mediaCache.ts', 'allowSignedFallback: false', 'shared feed prefetch must not sign public media');
// Repointed from the deprecated `MarketFeedScreen.tsx` re-export shim, which
// contains no implementation — the same stale-target bug the Runway
// responsiveness contract hit, where assertions ran against the shim and could
// never pass. The real screen is RunwayFeedScreen.
assertIncludes('src/features/feed/components/RunwayFeedScreen.tsx', 'lastSavedCheckKeyRef', 'feed saved status checks must dedupe stable item ID sets');
assertIncludes('app/search.tsx', 'SEARCH_SCREEN_DEBOUNCE_MS', 'search screen must debounce API-backed query changes');
assertIncludes('app/search.tsx', 'activeSearchRequestKeyRef', 'search screen must dedupe duplicate in-flight searches');
assertNotMatches(
  'app/search.tsx',
  /setFilterType\(option\.key\);[\s\S]{0,160}void runSearch\(query,\s*option\.key/,
  'search filter changes must not fire immediate duplicate searches beside the debounced effect',
);
assertIncludes('src/features/feed/utils/feedDiagnostics.ts', 'EXPO_PUBLIC_DEBUG_FEED', 'feed diagnostics must be opt-in');
assertIncludes('src/features/feed/utils/feedDiagnostics.ts', 'EXPO_PUBLIC_DEBUG_MEDIA', 'media diagnostics must be opt-in');
assertIncludes('src/features/feed/utils/feedDiagnostics.ts', 'EXPO_PUBLIC_DEBUG_SCROLL', 'gesture scroll diagnostics must be opt-in');
assertIncludes('src/features/feed/utils/feedDiagnostics.ts', 'EXPO_PUBLIC_DEBUG_NETWORK', 'API diagnostics must be opt-in');
assertIncludes('src/features/feed/utils/feedDiagnostics.ts', 'EXPO_PUBLIC_DEBUG_CATALOG', 'catalog/shop diagnostics must be opt-in');
assertIncludes('src/features/feed/utils/feedDiagnostics.ts', "case 'scroll'", 'scroll diagnostics must use their own debug scope');
assertNotMatches('src/features/feed/utils/feedDiagnostics.ts', /EXPO_PUBLIC_DEBUG_THREADLY/, 'normal QA diagnostics must not be re-enabled by one global debug flag');

assertIncludes('app/(tabs)/catalog/index.tsx', 'completedTaskRefreshKeyRef', 'completed design tasks must not force-refresh collections repeatedly on route remount');
assertIncludes('app/(tabs)/catalog/index.tsx', 'WIEZ_SAVED_STATUS_STALE_TIME_MS', 'catalog saved checks must use query staleTime instead of repeating on rerender');
assertIncludes('app/(tabs)/catalog/index.tsx', "queryKeys.saved.batch('COLLECTION', savedCatalogIds)", 'catalog saved checks must use a stable saved batch query key');
assertIncludes('app/(tabs)/catalog/index.tsx', "enabled={dataActiveTab === 'Shop' || Boolean(routeProductId)}", 'brand products should not load while the Shop tab is inactive');
assertIncludes('app/(tabs)/catalog/index.tsx', "enabled={dataActiveTab === 'Reviews'}", 'brand reviews should not load while the Reviews tab is inactive');
assertIncludes('components/commerce/UnifiedProductCard.tsx', 'allowSignedFallback', 'product cards must expose signed fallback control');
assertIncludes('components/catalog/BrandShopTab.tsx', 'allowSignedFallback={false}', 'public brand shop media must not request signed URLs first');
assertIncludes('components/catalog/BrandShopTab.tsx', 'brandShopDevLog', 'brand shop diagnostics must be gated');

if (failures.length > 0) {
  console.error('Performance regression guard failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log('Performance regression guard passed.');
