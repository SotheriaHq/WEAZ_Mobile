const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

let checks = 0;
const failures = [];

function check(label, condition) {
  checks += 1;
  if (!condition) failures.push(label);
}


const wiezPerf = read('src/perf/wiezPerf.ts');

check(
  'wiezPerf prefers performance.now() over Date.now()',
  /\}\)\.performance;/.test(wiezPerf) &&
    /typeof perf\.now === 'function'/.test(wiezPerf) &&
    /return \(\) => perf\.now!\(\)/.test(wiezPerf),
);
check(
  'wiezPerf keeps a Date.now fallback for non-RN runtimes',
  /return \(\) => Date\.now\(\)/.test(wiezPerf),
);
check(
  'wiezPerf never computes a stage offset from Date.now()',
  !/Date\.now\(\) - /.test(wiezPerf),
);


check(
  'wiezPerf emits on console.warn outside __DEV__ so release bundles report',
  /if \(__DEV__\) console\.log\(line\);\s*\n\s*else console\.warn\(line\);/.test(wiezPerf),
);

const babelConfig = read('babel.config.js');
check(
  'babel strips console.log in production but keeps warn/error',
  /transform-remove-console/.test(babelConfig) &&
    /exclude: \['error', 'warn'\]/.test(babelConfig),
);

const easJson = JSON.parse(read('eas.json'));
check(
  'the EAS preview profile bundles the instrumentation flag',
  easJson.build.preview.env.EXPO_PUBLIC_DEBUG_NAV === '1',
);
check(
  'the EAS production profile does NOT bundle the instrumentation flag',
  !easJson.build.production.env ||
    easJson.build.production.env.EXPO_PUBLIC_DEBUG_NAV === undefined,
);


for (const [stage, tNumber] of Object.entries({
  tap: 'T0',
  navigation_initiated: 'T1',
  transition_begin: 'T2',
  screen_mount: 'T3',
  first_meaningful_render: 'T4',
  cache_lookup_begin: 'T5',
  cache_result: 'T6',
  request_begin: 'T7',
  response_available: 'T8',
  data_usable: 'T9',
  skeleton_removed: 'T10',
})) {
  check(
    `stage ${stage} is declared as ${tNumber}`,
    new RegExp(`${stage}: '${tNumber}'`).test(wiezPerf),
  );
}


for (const interval of ['T0->T1', 'T1->T3', 'T3->T4', 'T4->T10', 'T0->T4']) {
  check(`summary reports ${interval}`, wiezPerf.includes(`${interval}=`));
}
check(
  'a stage that never fired reports n/a rather than a fabricated number',
  /return value === null \? 'n\/a'/.test(wiezPerf),
);


check(
  'a new flow always restarts its own clock',
  /export function perfBeginFlow\(label: string\): void \{[\s\S]*?startedAt: now\(\)/.test(
    wiezPerf,
  ),
);
check(
  'an unfinished flow is closed as abandoned rather than left open',
  /closeFlow\(activeFlow, 'abandoned'\)/.test(wiezPerf),
);
check(
  'a flow that never completes still publishes a partial summary',
  /FLOW_WATCHDOG_MS/.test(wiezPerf) && /closeFlow\(flow, 'timeout'\)/.test(wiezPerf),
);

const navPerf = read('src/utils/navPerf.ts');
check(
  'navPerf no longer latches a stale tap timestamp across flows',
  !/if \(!activeFlow\) \{\s*\n\s*activeFlow = flow;/.test(navPerf),
);
check(
  'navPerf restarts its clock when the flow changes or the last one ended',
  /if \(activeFlow !== flow \|\| flowEnded\) \{/.test(navPerf),
);
check(
  'dataReady no longer zeroes the clock and untimes every later stage',
  !/emit\('data_ready', f\);\s*\n\s*activeFlow = null;\s*\n\s*tapAt = 0;/.test(navPerf),
);
check(
  'navPerf forwards every stage into the T-timeline from one place',
  /bridgeNavPerfStage\(stage, flow\)/.test(navPerf),
);
check(
  'navPerf no longer logs unconditionally at module load',
  !/^console\.log\('\[NAV_PERF DEBUG\]/m.test(navPerf),
);


const bridge = read('src/perf/navPerfBridge.ts');
check(
  'shell_visible is NOT mapped to first_meaningful_render',
  !/shell_visible: 'first_meaningful_render'/.test(bridge),
);
check(
  'first_visible_ui is NOT mapped to first_meaningful_render',
  !/first_visible_ui: 'first_meaningful_render'/.test(bridge),
);
check(
  'a painted cached snapshot IS mapped to first_meaningful_render',
  /stale_ui_rendered: 'first_meaningful_render'/.test(bridge),
);
check('the bridge cannot throw into the app', /\} catch \{/.test(bridge));


const networkTrace = read('src/api/networkTrace.ts');
check(
  'T7 is recorded regardless of the dev-only trace flag',
  /if \(perfEnabled\(\)\) \{[\s\S]*?perfMark\('request_begin'/.test(networkTrace),
);
check(
  'T8 is recorded regardless of the dev-only trace flag',
  /perfMark\('response_available'/.test(networkTrace),
);
check(
  'T7/T8 run BEFORE the isTraceEnabled early return',
  networkTrace.indexOf("perfMark('request_begin'") <
    networkTrace.indexOf('if (!isTraceEnabled) return config;'),
);
check(
  'the perf path does not stringify response bodies',
  !/estimateResponseSize[\s\S]{0,200}perfMark/.test(networkTrace),
);
check(
  'T8 reports a real round trip from a monotonic start stamp',
  /__wiezPerfStartedAt/.test(networkTrace) && /rttMs=/.test(networkTrace),
);

const httpClient = read('src/api/httpClient.ts');
check(
  'the pre-transport auth gate is measured separately from the request',
  /auth_hydration_wait/.test(httpClient),
);
check(
  'the auth gate is timed around the await, not after it',
  httpClient.indexOf('const gateStartedAt') <
    httpClient.indexOf('await waitForAuthHydration'),
);


const cachedQuery = read('src/cache/cachedQuery.ts');
check(
  'the query cache lookup reports both T5 and T6',
  /perfMark\('cache_lookup_begin'/.test(cachedQuery) &&
    /perfMark\('cache_result'/.test(cachedQuery),
);
check(
  'the cache verdict reaches the flow summary',
  /query_cache_miss/.test(cachedQuery) && /query_cache_hit/.test(cachedQuery),
);

const restoreProbe = read('src/perf/CacheRestoreProbe.tsx');
check('the persisted-cache restore window is measured', /useIsRestoring/.test(restoreProbe));
check(
  'the restore probe distinguishes "already restored" from a measured window',
  /alreadyRestoredBeforeFirstRender/.test(restoreProbe),
);

const queryProvider = read('src/query/QueryProvider.tsx');
check(
  'the restore probe is mounted inside the restoring provider',
  queryProvider.indexOf('<IsRestoringProvider') !== -1 &&
    queryProvider.indexOf('<IsRestoringProvider') <
    queryProvider.indexOf('<CacheRestoreProbe />'),
);
check(
  'the stock per-event persister is not used',
  !/PersistQueryClientProvider\b[^,]*from|<PersistQueryClientProvider|persistQueryClientSubscribe/.test(queryProvider),
);
const studioWebViewSource = read('app/(tabs)/studio/webview.tsx');
check(
  'Studio recovers in-app, silently, never via the browser',
  !/openStudioInBrowser|BROWSER_FALLBACK_MS|Try in app/.test(studioWebViewSource) &&
    /MAX_SILENT_RELOADS/.test(studioWebViewSource),
);
check(
  'Studio Back never uses router.back() and walks sub-page → section → Dashboard → Catalogue',
  /const handleStudioBack = useCallback/.test(studioWebViewSource) &&
    /onPress=\{handleStudioBack\}/.test(studioWebViewSource) &&
    !/router\.back\(\)/.test(studioWebViewSource.slice(studioWebViewSource.indexOf('const closeStudio'), studioWebViewSource.indexOf('const closeStudio') + 900)),
);
check(
  'island pops back to the Studio WebView from native Studio screens',
  /onNativeStudioSubScreen && router\.canDismiss\(\)/.test(read('app/(tabs)/_layout.tsx')),
);
const freezeSource = read('src/navigation/freezeHiddenTabs.tsx');
check(
  'hidden tabs are never suspended (no react-freeze, no display:none teardown)',
  !/from 'react-freeze'/.test(freezeSource) &&
    !/Suspense|display:\s*'none'/.test(freezeSource.slice(freezeSource.indexOf('import type React'))) &&
    /export function freezeHiddenTabLayout\(\{ children \}: TabLayoutArgs\) \{\s*return <ThemeDeferredWhileHidden>\{children\}<\/ThemeDeferredWhileHidden>;/.test(
      freezeSource,
    ),
);
check(
  'a theme change repaints the screen on display first; hidden tabs follow deferred',
  /<DeferredThemeScope deferred=\{!focused\}>/.test(freezeSource) &&
    /React\.useDeferredValue\(parent\)/.test(read('src/theme/ThemeProvider.tsx')) &&
    !/React\.startTransition\(\(\) => \{\s*setModeState/.test(read('src/theme/ThemeProvider.tsx')),
);
check(
  'the Studio stack does not freeze the WebView under Finance/Staff',
  /freezeOnBlur: false/.test(read('app/(tabs)/studio/_layout.tsx')),
);
check(
  'island touch-down is recognised and painted on the UI thread',
  (() => {
    const islandSrc = read('components/navigation/NativeIslandBottomNav.tsx');
    const rootLayout = read('app/_layout.tsx');
    return (
      /useTapGesture\(\{/.test(islandSrc) &&
      /onBegin: \(\) => \{\s*'worklet';\s*pressedKey\.value = itemKey;\s*scheduleOnRN\(routeFromTouchDown\);/.test(islandSrc) &&
      /<GestureDetector gesture=\{tap\}>/.test(islandSrc) &&
      /<GestureHandlerRootView style=\{styles\.appRoot\}>/.test(rootLayout) &&
      /"react-native-gesture-handler": "3\.0\.0"/.test(read('package.json'))
    );
  })(),
);
check(
  'links and header controls act while the finger is down (QuickPressable)',
  (() => {
    const quick = read('components/ui/QuickPressable.tsx');
    const users = [
      'components/ui/IconButton.tsx',
      'components/ui/AppFloatingMenu.tsx',
      'components/ui/InlineNavLink.tsx',
      'src/features/feed/components/RunwayFeedScreen.tsx',
      'components/catalog/BrandProfileHeader.tsx',
    ];
    return (
      /const EARLY_PRESS_MS = 60;/.test(quick) &&
      /const EARLY_PRESS_SLOP_PX = 3;/.test(quick) &&
      /const early = Boolean\(onPress\) && !onLongPress;/.test(quick) &&
      /if \(state\?\.fired\) return;/.test(quick) &&
      users.every((file) => /<QuickPressable/.test(read(file)))
    );
  })(),
);
check(
  "Runway's fixed header acts on touch-down",
  (() => {
    const quick = read('components/ui/QuickPressable.tsx');
    const runway = read('src/features/feed/components/RunwayFeedScreen.tsx');
    return (
      /actOnTouchDown\?: boolean;/.test(quick) &&
      /if \(actOnTouchDown\) \{\s*state\.fired = true;/.test(quick) &&
      /actOnTouchDown\s+onPress=\{handleOpenNotifications\}/.test(runway) &&
      /actOnTouchDown\s+onPress=\{handleOpenSearch\}/.test(runway)
    );
  })(),
);
check(
  'hidden Studio does not take Android Back from other screens',
  /useFocusEffect\(useCallback\(\(\) => \{\s*if \(Platform\.OS !== 'android'\) return undefined;/.test(
    studioWebViewSource,
  ),
);
check(
  'island chip focus reaches its worklets as a shared value',
  (() => {
    const islandSrc = read('components/navigation/NativeIslandBottomNav.tsx');
    return (
      /const focusedValue = useSharedValue\(focused\);/.test(islandSrc) &&
      !/\}, \[activeGlass, focused, itemKey, pressedKey\]\);/.test(islandSrc)
    );
  })(),
);
check(
  'pushed screens open with the 150ms fade, not the 400ms slide',
  (() => {
    const layouts = [
      'app/_layout.tsx',
      'app/(tabs)/catalog/_layout.tsx',
      'app/(tabs)/catalog/create-design/_layout.tsx',
      'app/(tabs)/studio/_layout.tsx',
    ].map(read);
    return (
      layouts.every((src) => !/animation:\s*'slide_from_right'/.test(src)) &&
      /screenOptions=\{\{[\s\S]*?animation: 'fade',[\s\S]*?\}\}>/.test(layouts[0]) &&
      /measureSyncBlock\('RoutePush', \(\) => router\.push\(href as never\)\)/.test(
        read('src/utils/mobileNavigation.ts'),
      )
    );
  })(),
);
check(
  'Catalogue does not re-render on blur/focus for nothing',
  (() => {
    const catalog = read('app/(tabs)/catalog/index.tsx');
    return (
      !/setIsFocused/.test(catalog) &&
      /JSON\.stringify\(next\) === JSON\.stringify\(current\) \? current : next/.test(catalog)
    );
  })(),
);
check(
  'leaving Studio uses the direct tab jump, not URL resolution',
  /if \(jumpToIslandTabRoot\(hasBrandWorkspace \? 'catalog' : 'me'\)\) return;/.test(
    studioWebViewSource,
  ) &&
    /type: 'JUMP_TO', payload: \{ name: tabName, params:/.test(
      read('src/navigation/islandTabStack.ts'),
    ),
);
check(
  'Catalogue does not subscribe to the app URL',
  (() => {
    const catalog = read('app/(tabs)/catalog/index.tsx');
    return !/usePathname\(/.test(catalog) && /useRoute\(\)\.name/.test(catalog);
  })(),
);
const floatingMenuSource = read('components/ui/AppFloatingMenu.tsx');
const optionPressBody = floatingMenuSource.slice(floatingMenuSource.indexOf('const handleOptionPress'));
check(
  'a menu option unmounts the menu before it navigates',
  /useRegisterOpenOverlay\(internalVisible\)/.test(floatingMenuSource) &&
    optionPressBody.indexOf('setInternalVisible(false)') !== -1 &&
    optionPressBody.indexOf('setInternalVisible(false)') < optionPressBody.indexOf('optionOnPress()'),
);
check(
  'sheets register as open overlays',
  /useRegisterOpenOverlay\(mounted\)/.test(read('components/ui/AppBottomSheet.tsx')),
);
check(
  'card pulses are bounded',
  /iterations: status === 'bagging' \? -1 : 3/.test(read('components/ui/BagPulseIcon.tsx')) &&
    /iterations: 3/.test(read('components/ui/NewDropBadge.tsx')) &&
    /return \(\) => loop\.stop\(\)/.test(read('components/ui/NewDropBadge.tsx')),
);
const queryPersistorSource = read('src/query/queryPersistor.ts');
check(
  'the cache is saved after a quiet window and on background, not per event',
  /PERSIST_QUIET_MS/.test(queryPersistorSource) &&
    /state === 'background'/.test(queryPersistorSource) &&
    /isPersistableWiezQueryKey\(event\.query\.queryKey\)/.test(queryPersistorSource),
);


const threadMonitor = read('src/perf/jsThreadMonitor.ts');
check(
  'JS-thread stalls are sampled so late requests can be attributed',
  /setInterval/.test(threadMonitor) && /js_thread_blocked/.test(threadMonitor),
);
check(
  'a stall annotates the flow it happened during',
  /perfAnnotate\('js_thread_blocked'\)/.test(threadMonitor),
);
check(
  'the monitor is inert without the debug flag',
  /if \(!perfEnabled\(\)/.test(threadMonitor),
);

const rootLayout = read('app/_layout.tsx');
check('the thread monitor starts at boot', /startJsThreadMonitor\(\)/.test(rootLayout));


const stageHooks = read('src/perf/usePerfStages.ts');
check(
  'T10 comes from a real loading flag, and a cache-hit open is labelled',
  /never_shown/.test(stageHooks) && /perfAnnotate\('no_skeleton'\)/.test(stageHooks),
);

for (const [file, label] of [
  ['app/(tabs)/me.tsx', 'me'],
  ['app/profile/[id].tsx', 'profile detail'],
  ['src/features/feed/components/RunwayFeedScreen.tsx', 'runway'],
]) {
  check(`${label} reports T10`, /useSkeletonTiming\(/.test(read(file)));
}
for (const [file, label] of [
  ['app/(tabs)/me.tsx', 'me'],
  ['app/profile/[id].tsx', 'profile detail'],
]) {
  check(`${label} reports T4 from real content`, /useFirstMeaningfulRender\(/.test(read(file)));
}


check(
  'the summary carries accumulated thread-stall time, not just a boolean',
  /blockedMs=/.test(wiezPerf) && /perfAddBlockedMs/.test(wiezPerf),
);
check(
  'a stall adds its duration to the flow it happened during',
  /perfAddBlockedMs\(drift[,)]/.test(threadMonitor),
);
check(
  'the summary distinguishes "already mounted" from "never arrived"',
  /mounted=\$\{flow\.stages\.has\('screen_mount'\)/.test(wiezPerf),
);
check(
  'a kept-alive tab can still report T3 on focus',
  /useFocusEffect/.test(stageHooks) && /export function useScreenArrival/.test(stageHooks),
);
check(
  'focus-based arrival reuses screen_mount so a cold mount still wins',
  /perfMark\('screen_mount', \{ detail: `\$\{label\}:focus`/.test(stageHooks),
);
for (const [file, label] of [
  ['app/(tabs)/me.tsx', 'me'],
  ['app/profile/[id].tsx', 'profile detail'],
  ['src/features/feed/components/RunwayFeedScreen.tsx', 'runway'],
]) {
  check(`${label} reports arrival on revisit`, /useScreenArrival\(/.test(read(file)));
}


const island = read('components/navigation/NativeIslandBottomNav.tsx');

check(
  'the summary reports press -> active pill latency',
  /indicatorMs=/.test(wiezPerf) && /perfRecordIndicatorVisible/.test(wiezPerf),
);
check(
  'the pill timestamp is first-write-wins',
  /if \(activeFlow\.indicatorAt !== null\) return;/.test(wiezPerf),
);
check(
  'the bridge routes active_indicator_visible into that field',
  /stage === 'active_indicator_visible'/.test(bridge) &&
    /perfRecordIndicatorVisible\(\)/.test(bridge),
);
check(
  'the pill is driven by a UI-thread shared value, not a React commit',
  /useSharedValue<string \| null>\(null\)/.test(island) &&
    /useAnimatedStyle\(\(\) => \{/.test(island) &&
    /const pressed = pressedKey\.value/.test(island) &&
    !/pressedKey\?\.value/.test(island),
);
const paintCandidateBody = (() => {
  const start = island.indexOf('const paintCandidate');
  if (start < 0) return '';
  const end = island.indexOf('}, [pressedKey]);', start);
  return end < 0 ? '' : island.slice(start, end);
})();
const firstReactSetterAt = (() => {
  const match = /\bset[A-Z]\w*\(/.exec(paintCandidateBody);
  return match ? match.index : -1;
})();
check(
  'the pressed key is written before any React state in the press path',
  paintCandidateBody.includes('pressedKey.value = item.key;') &&
    firstReactSetterAt > -1 &&
    paintCandidateBody.indexOf('pressedKey.value = item.key;') < firstReactSetterAt,
);
const fixedPressInBody = (() => {
  const start = island.indexOf('const handleFixedPressIn = React.useCallback(');
  if (start < 0) return '';
  const end = island.indexOf('const handleFixedPress =', start);
  return end < 0 ? '' : island.slice(start, end);
})();
for (const [name, body] of [
  ['the dock press path', fixedPressInBody],
]) {
  const readAt = body.indexOf('perfTouchQueueMs(');
  const paintAt = body.indexOf('paintCandidate(item);');
  check(
    `${name} reads the touch clock before it paints`,
    body.length > 0 && readAt > -1 && paintAt > -1 && readAt < paintAt,
  );
  check(
    `${name} records the queue reading onto the flow`,
    /perfRecordTouchQueue\(queuedMs\)/.test(body),
  );
}
check(
  'the dock press handler still accepts a touch event for the timestamp',
  /pressIn: handleFixedPressIn/.test(island) &&
    /handleFixedPressIn = React\.useCallback\(\s*\(item: NativeIslandNavItem, event\?: GestureResponderEvent\)/.test(
      island,
    ),
);
check(
  'the touch-queue reading travels with its baseline sample count',
  /touchQueueMs=\$\{/.test(wiezPerf) && /baseN=\$\{touchClockSamples\}/.test(wiezPerf),
);
check(
  'the touch clock keeps the minimum offset seen, not the first or the latest',
  /if \(offset < touchClockOffset\) \{/.test(wiezPerf) &&
    /touchClockOffset = offset;/.test(wiezPerf) &&
    !/touchClockOffset = now\(\)/.test(wiezPerf),
);
check(
  'a flow with no finger touch reports the queue as n/a rather than zero',
  /touchQueueMs: null,/.test(wiezPerf) &&
    /flow\.touchQueueMs === null \? 'n\/a'/.test(wiezPerf),
);
check(
  'the island keeps no write-only React copy of the pressed key',
  !/const \[pressedItemKey/.test(island) &&
    !/setPressedItemKey\(/.test(island) &&
    !/onPressOut=\{clearPressedItem\}/.test(island),
);
check(
  'the glyph and label brighten on the UI thread, not on React focus',
  /const glyphStyle = useAnimatedStyle\(/.test(island) &&
    /const activeLabelStyle = useAnimatedStyle\(/.test(island) &&
    /const inactiveLabelStyle = useAnimatedStyle\(/.test(island) &&
    /<Animated\.View style=\{\[styles\.tabEmojiWrap, glyphStyle\]\}>/.test(island) &&
    /style=\{inactiveLabelStyle\}/.test(island) &&
    /style=\{\[styles\.tabLabelActive, activeLabelStyle\]\}/.test(island),
);
check(
  'no focus cue is left behind on a React-driven opacity',
  !/opacity: focused \?/.test(island),
);
check(
  'the UI-thread pressed key is bounded so it cannot strand a lit chip',
  /PRESSED_KEY_MAX_MS/.test(island) &&
    /pressedKeyResetRef/.test(island) &&
    /const confirmed = items\.some\(\(item\) => item\.key === pressed && item\.active\)/.test(
      island,
    ),
);
check(
  'the pill still honours React-confirmed focus, so untapped routes light up',
  /pressed != null \? pressed === itemKey : focused/.test(island),
);
const pillStyleBody = (() => {
  const start = island.indexOf('const pillStyle = useAnimatedStyle(');
  if (start < 0) return '';
  const end = island.indexOf('const inactiveGlyphOpacity', start);
  return end < 0 ? '' : island.slice(start, end);
})();
check(
  'the pill is painted by an animated style on the UI thread',
  /<Animated\.View style=\{\[styles\.tabChipFill, pillStyle\]\}/.test(island) &&
    pillStyleBody.length > 0 &&
    /const pressed = pressedKey\.value;/.test(pillStyleBody) &&
    /opacity: isActive \? 1 : 0,/.test(pillStyleBody),
);
check(
  'the chip box itself no longer animates',
  /const chipStyle = \[styles\.tabChip, compact && styles\.tabChipCompact\];/.test(island) &&
    !/const chipStyle = \[[^\]]*pillStyle\]/.test(island),
);
check(
  'only colour changes on focus (borderWidth toggling re-clips the glyph)',
  !/borderWidth: focused/.test(island) && !/borderWidth: isActive/.test(island),
);
check(
  'the disproven React-transition indirection is gone',
  !/React\.startTransition\(/.test(island),
);
check(
  'the scrolling dock decides tap-or-swipe on the UI thread',
  /const SCROLL_DOCK_HOLD_MS = 110;/.test(island) &&
    /const SCROLL_DOCK_HOLD_SLOP_PX = 4;/.test(island) &&
    /const TAP_SLOP_PX = 8;/.test(island) &&
    /useLongPressGesture\(\{[\s\S]*?minDuration: SCROLL_DOCK_HOLD_MS,[\s\S]*?maxDistance: SCROLL_DOCK_HOLD_SLOP_PX,/.test(island) &&
    /useTapGesture\(\{[\s\S]*?maxDistance: TAP_SLOP_PX,/.test(island) &&
    /useCompetingGestures\(hold, tap\)/.test(island) &&
    !/EARLY_COMMIT_MS|gesture\.timer/.test(island),
);


const warmup = read('src/profile/shopperProfileWarmup.ts');
check(
  'the six-request profile fan-out is bounded by marks',
  /profile_fanout_began/.test(warmup) && /profile_fanout_settled/.test(warmup),
);
check(
  'the fan-out names its slowest request, not just its total',
  /slowest=/.test(warmup) && /getMe=/.test(warmup),
);

const persistentCache = read('src/state/persistentScreenCache.ts');
check(
  'the boot warm-cache prime is bounded by marks',
  /warm_cache_prime_began/.test(persistentCache) &&
    /warm_cache_prime_finished/.test(persistentCache),
);


const capture = read('scripts/capture-device-logs.js');
check('the log capture can filter the T-timeline', /--perf/.test(capture));
check('the log capture can filter to flow summaries only', /--summary/.test(capture));
check(
  '--nav still captures both instruments',
  /includes\('\[NAV_PERF\]'\) \|\| line\.includes\('\[WIEZ-PERF\]'\)/.test(capture),
);



const brandAccess = read('src/auth/brandAccess.ts');
const catalogScreen = read('app/(tabs)/catalog/index.tsx');
const publicProfile = read('app/profile/[id].tsx');
const islandConfig = read('src/navigation/nativeIslandConfig.ts');
const tabsLayout = read('app/(tabs)/_layout.tsx');
const mobileNav = read('src/utils/mobileNavigation.ts');

check(
  'owner identity accepts every id the account is reachable by',
  /export function getSelfIdentityIds/.test(brandAccess) &&
    /export function isSelfIdentity/.test(brandAccess) &&
    /user\.activeBrandId/.test(brandAccess),
);
check(
  'the catalogue decides owner by identity set, not a single id comparison',
  /isSelfIdentity\(user, routeBrandId\)/.test(catalogScreen) &&
    !/routeBrandId === activeBrandId/.test(catalogScreen),
);
check(
  'your own id on the public profile screen redirects to your own surface',
  /isSelfIdentity\(user, profileId\)/.test(publicProfile) &&
    /<Redirect href=/.test(publicProfile),
);
check(
  'a visited catalogue or profile lights no island chip',
  /isVisitorCatalogPath/.test(islandConfig) &&
    /startsWith\('\/profile\/'\) \|\| isVisitorCatalogPath\(normalized\)\) return null/.test(
      islandConfig,
    ),
);
check(
  'the island key mapping can answer "none"',
  /export function mapPathnameToIslandKey\(pathname: string\): NativeIslandKey \| null/.test(
    islandConfig,
  ),
);
check(
  'a tab jump selects its root in one action and dismisses a root overlay',
  /TAB_ROOT_PATHS/.test(tabsLayout) &&
    /jumpToIslandTabRoot\(tabName\)/.test(tabsLayout) &&
    /normCurrent.startsWith\('\/catalog\/'\)/.test(tabsLayout) &&
    /router.dismissTo\(fallbackRoute/.test(tabsLayout)
);
check(
  'drill-down pushes are single-flight so queued taps cannot stack screens',
  /singleFlight\?: boolean/.test(mobileNav) &&
    /navigation_ignored_in_flight/.test(mobileNav) &&
    /pushQuietUntil/.test(mobileNav) &&
    /PUSH_QUIET_MAX_MS = 1_200/.test(mobileNav) &&
    /noteDrillDownSettled/.test(mobileNav) &&
    /armDrillDownQuiet\(target\)/.test(mobileNav) &&
    /\{ singleFlight: true \}/.test(mobileNav),
);

check(
  'the catalogue never uses brand IDENTITY as the owner PERMISSION',
  /canManageCatalog\(user\) \|\| isUnprovisionedBrandPrincipal\(user\)/.test(catalogScreen) &&
    !/canManageCatalog\(user\) \|\| isBrandAccount\(user\)/.test(catalogScreen) &&
    /user\?\.type !== 'BRAND'/.test(brandAccess) &&
    /getActiveMemberships\(user\)\.length === 0/.test(brandAccess),
);
check(
  'the long quiet window is only given to screens that can end it',
  /const DRILL_DOWN_SETTLE_PREFIXES = \[/.test(mobileNav) &&
    /expectsSettleSignal\(target\) \? PUSH_QUIET_MAX_MS : PUSH_BURST_MS/.test(mobileNav) &&
    /armDrillDownQuiet\(target\)/.test(mobileNav) &&
    /'tabs→catalog',/.test(mobileNav),
);

const islandTabStack = read('src/navigation/islandTabStack.ts');
check(
  'a parked visitor catalogue is replaced, not only popped when it has history',
  /type: 'POP_TO'/.test(islandTabStack) &&
    /payload: \{ name: 'index', merge: false \}/.test(islandTabStack) &&
    !/type: 'POP_TO_TOP'/.test(islandTabStack),
);

const islandNav = read('components/navigation/NativeIslandBottomNav.tsx');
check(
  'the island pill reads the pressed key directly and exclusively',
  /const pressed = pressedKey\.value/.test(islandNav) &&
    /pressed != null \? pressed === itemKey : focused/.test(islandNav) &&
    !/pressedKey\?\.value/.test(islandNav) &&
    !/item\.active \|\| immediateActiveKey/.test(islandNav),
);

const runwayFeed = read('src/features/feed/components/RunwayFeedScreen.tsx');
check(
  'opening your own runway card resets to the owner catalogue',
  /isOwnCatalogueTarget\(user, normalizedBrandId, username\)/.test(runwayFeed) &&
    /popIslandTabStackToRoot\('catalog'\)/.test(runwayFeed) &&
    /topLevelNavigate\('\/catalog'/.test(runwayFeed),
);


const commitCost = read('src/perf/commitCost.ts');

check(
  'a stall names the work inside it, not just its duration',
  /drainCommitAttribution\(drift\)/.test(threadMonitor) &&
    /by=\$\{drainCommitAttribution/.test(threadMonitor),
);

check(
  'work the ledger cannot account for is reported, not hidden',
  /unattributed=/.test(commitCost) &&
    /Math\.max\(0, observedMs - accounted\)/.test(commitCost),
);

check(
  'the flow summary keeps the worst single commit rather than a window total',
  /worstCommit=/.test(wiezPerf) &&
    /activeFlow\.worstCommit\.selfMs >= selfMs\) return/.test(wiezPerf) &&
    !/activeFlow\.worstCommit\.selfMs \+=/.test(wiezPerf) &&
    !/activeFlow\.worstCommit\.inclusiveMs \+=/.test(wiezPerf),
);

check(
  'the synchronous press handler is measured and published as handlerMs',
  /measurePressHandler\(\(\) => \{/.test(islandNav) &&
    /perfRecordHandlerMs\(elapsed\)/.test(commitCost) &&
    /handlerMs=/.test(wiezPerf),
);

check(
  'the attribution probe is inert when tracing is off',
  /if \(!perfEnabled\(\)\) return run\(\)/.test(commitCost) &&
    /startedAt\.current = perfEnabled\(\) \? now\(\) : 0/.test(commitCost),
);

check(
  'every island tab destination can report T3 on a revisit, not only a cold mount',
  /useScreenArrival\('tabs→catalog'\)/.test(read('app/(tabs)/catalog/index.tsx')) &&
    /useScreenArrival\('tabs→inbox'\)/.test(read('app/(tabs)/inbox.tsx')) &&
    /useScreenArrival\('tabs→runway'\)/.test(runwayFeed) &&
    /useScreenArrival\('tabs→market'\)/.test(
      read('src/features/market/v2/components/MarketV2HomeScreen.tsx'),
    ),
);

const tabLayoutSrc = read('app/(tabs)/_layout.tsx');
check(
  'the tab shell and the island are both measurable, so neither is convicted on suspicion',
  /useCommitCost\('TabShell'\)/.test(tabLayoutSrc) &&
    /useCommitCost\('Island'\)/.test(islandNav),
);

check(
  'commit attribution ranks on self time, with inclusive kept alongside',
  /activeFlow\.worstCommit\.selfMs >= selfMs\) return/.test(wiezPerf) &&
    /self=\$\{fmt\(flow\.worstCommit\.selfMs\)\}ms/.test(wiezPerf) &&
    /incl=\$\{fmt\(flow\.worstCommit\.inclusiveMs\)\}ms/.test(wiezPerf),
);

check(
  'self time subtracts descendant self totals, not descendant inclusive totals',
  /completedSelfTotal \+= self;/.test(commitCost) &&
    /const descendants = completedSelfTotal - descendantSelfAtStart\.current;/.test(
      commitCost,
    ) &&
    /Math\.max\(0, inclusive - descendants\)/.test(commitCost),
);

check(
  'the feed screen, its list and its rows are separately attributable',
  /useCommitCost\('Runway'\)/.test(runwayFeed) &&
    /useCommitCost\('RunwayList'\)/.test(
      read('src/features/feed/components/RunwayFeedList.tsx'),
    ) &&
    /useCommitCost\('FeedItem'\)/.test(
      read('src/features/feed/components/RunwayFeedItem.tsx'),
    ),
);

const runwayList = read('src/features/feed/components/RunwayFeedList.tsx');
check(
  'the feed list skips a re-render whose props have not changed',
  /React\.memo\(RunwayFeedListInner\)/.test(runwayList),
);
const runwayListProps = (() => {
  const start = runwayFeed.indexOf('<RunwayFeedList');
  if (start < 0) return '';
  const end = runwayFeed.indexOf('renderItem={renderFeedItem}', start);
  return end < 0 ? '' : runwayFeed.slice(start, end);
})();
check(
  'nothing inline is passed to the memoized feed list',
  runwayListProps.length > 0 &&
    /keyExtractor=\{feedKeyExtractor\}/.test(runwayListProps) &&
    /refreshControl=\{feedRefreshControl\}/.test(runwayListProps) &&
    !/=\{\(/.test(runwayListProps) &&
    !/=\{\s*</.test(runwayListProps),
);

check(
  'the flow summary carries per-label commit counts',
  /commits=\$\{commitBreakdown\(flow\)\}/.test(wiezPerf) &&
    /\$\{label\}=worst\$\{fmt\(entry\.worstMs\)\}ms×\$\{entry\.count\}/.test(wiezPerf) &&
    /running\.count \+= 1;/.test(wiezPerf),
);

check(
  'per-label commit time is the worst single span, not an accumulated total',
  /if \(selfMs > running\.worstMs\) running\.worstMs = selfMs;/.test(wiezPerf) &&
    !/running\.selfMs \+=/.test(wiezPerf),
);

check(
  'every context provider above the tab tree is attributable',
  /useCommitCost\('P:ScreenChrome'\)/.test(read('src/system/ScreenChrome.tsx')) &&
    /useCommitCost\('P:Theme'\)/.test(read('src/theme/ThemeProvider.tsx')) &&
    /useCommitCost\('P:Auth'\)/.test(read('src/auth/AuthContext.tsx')) &&
    /useCommitCost\('P:BagCount'\)/.test(
      read('src/features/bagging/BagCountContext.tsx'),
    ) &&
    /useCommitCost\('P:BagFlow'\)/.test(
      read('src/features/bagging/BagFlowProvider.tsx'),
    ) &&
    /useCommitCost\('P:Toast'\)/.test(read('src/toast/ToastContext.tsx')),
);

check(
  'the screen-chrome context depends on inset numbers, not the insets object',
  /\[insetBottom, insetLeft, insetRight, insetTop, windowHeight, windowWidth\]/.test(
    read('src/system/ScreenChrome.tsx'),
  ) &&
    !/\[bottomSystemInset, insets, windowHeight, windowWidth\]/.test(
      read('src/system/ScreenChrome.tsx'),
    ),
);

const tabTreeDeps = (() => {
  const start = tabLayoutSrc.indexOf('const tabNavigatorTree = useMemo(');
  if (start < 0) return null;
  const end = tabLayoutSrc.indexOf('</Tabs>', start);
  if (end < 0) return null;
  const after = tabLayoutSrc.slice(end, end + 400);
  const match = after.match(/\[([^\]]*)\]/);
  return match ? match[1] : null;
})();
check(
  'the navigator subtree keeps a stable element identity across shell re-renders',
  tabTreeDeps !== null &&
    /\{tabNavigatorTree\}/.test(tabLayoutSrc) &&
    !/\bpathname\b/.test(tabTreeDeps) &&
    !/optimisticActiveKey/.test(tabTreeDeps) &&
    !/displayedActiveKey/.test(tabTreeDeps) &&
    !/islandItems/.test(tabTreeDeps) &&
    !/globalParams/.test(tabTreeDeps) &&
    !/studioRouteKeyParam/.test(tabTreeDeps),
);

const authContext = read('src/auth/AuthContext.tsx');
const catalogIndex = read('app/(tabs)/catalog/index.tsx');

const updateUserBody = (() => {
  const start = authContext.indexOf('const updateUser = useCallback(');
  if (start < 0) return '';
  const end = authContext.indexOf('const setActiveBrandId = useCallback(', start);
  return end < 0 ? '' : authContext.slice(start, end);
})();
const bailoutAt = updateUserBody.indexOf('if (!changesSomething) {');
const spreadAt = updateUserBody.indexOf('const nextUser: AuthUser = { ...current };');
const bailoutReturn =
  bailoutAt > -1
    ? updateUserBody.slice(bailoutAt, updateUserBody.indexOf('}', bailoutAt) + 1)
    : '';
check(
  'a no-op patch does not replace the auth user',
  updateUserBody.length > 0 &&
    bailoutAt > -1 &&
    spreadAt > -1 &&
    bailoutAt < spreadAt &&
    /Object\.is\(\(current as Record<string, unknown>\)\[key\], value\)/.test(updateUserBody),
);
check(
  'the bailout returns the EXISTING user, never a copy of it',
  bailoutReturn.includes('return current;') && !/return \{ \.\.\.current \}/.test(bailoutReturn),
);
check(
  'the routed tree is held stable across root re-renders',
  /const routedApp = useMemo\(\(\) => <RootStack \/>, \[\]\);/.test(rootLayout) &&
    /\{routedApp\}/.test(rootLayout) &&
    !/^\s*<RootStack \/>\s*$/m.test(rootLayout),
);
check(
  'the catalogue profile fetch cannot be rebuilt by the user it updates',
  /isSelfIdentity\(userRef\.current, data\.id\)/.test(catalogIndex) &&
    /\}, \[isOwner, profileQuery\.data, queryClient, targetBrandId, updateUser\]\);/.test(
      catalogIndex,
    ) &&
    /const userRef = useRef\(user\);/.test(catalogIndex),
);

check(
  'a request count that looks like a loop can name the endpoint',
  /requestPaths: Map<string, number>;/.test(wiezPerf) &&
    /stage === 'request_begin' && meta\?\.detail/.test(wiezPerf) &&
    /paths=\$\{pathBreakdown\(flow\)\}/.test(wiezPerf),
);
const pathBreakdownBody = (() => {
  const start = wiezPerf.indexOf('function pathBreakdown(');
  if (start < 0) return '';
  const end = wiezPerf.indexOf('function causeBreakdown(', start);
  return end < 0 ? '' : wiezPerf.slice(start, end);
})();
check(
  'the request tally is bounded and ordered by frequency',
  /flow\.requestPaths\.size < 24/.test(wiezPerf) &&
    pathBreakdownBody.length > 0 &&
    /\.sort\(\(a, b\) => b\[1\] - a\[1\] \|\| a\[0\]\.localeCompare\(b\[0\]\)\)/.test(
      pathBreakdownBody,
    ),
);

const setUserSites = (() => {
  const out = [];
  const re = /^([ \t]*)setUser\((null|selectedUser|\(current\))/gm;
  let m;
  while ((m = re.exec(authContext)) !== null) {
    out.push({ at: m.index, updater: m[2] === '(current)' });
  }
  return out;
})();
const unlabelledSites = setUserSites.filter(({ at, updater }) => {
  if (updater) {
    const bodyEnd = authContext.indexOf('  }, [', at);
    const body = bodyEnd < 0 ? authContext.slice(at) : authContext.slice(at, bodyEnd);
    return !body.includes('perfRecordUserMutation(');
  }
  return !authContext.slice(Math.max(0, at - 90), at).includes('perfRecordUserMutation(');
});
check(
  'every setUser site in AuthContext is labelled',
  setUserSites.length >= 8 && unlabelledSites.length === 0,
);

check(
  'the updateUser bailout is distinguishable from an applied patch',
  /perfRecordUserMutation\('updateUser:nochange:' \+ source\)/.test(authContext) &&
    /perfRecordUserMutation\('updateUser:equivalent:' \+ source\)/.test(authContext) &&
    /perfRecordUserMutation\('updateUser:patched:' \+ source\)/.test(authContext),
);
check(
  'no setUser site is labelled unknown',
  !/perfRecordUserMutation\('unknown'\)/.test(authContext),
);
const userSetBody = (() => {
  const start = wiezPerf.indexOf('function userSetBreakdown(');
  if (start < 0) return '';
  const end = wiezPerf.indexOf('function pathBreakdown(', start);
  return end < 0 ? '' : wiezPerf.slice(start, end);
})();
check(
  'the mutation tally is bounded, ordered, and on the summary line',
  /userMutations: Map<string, number>;/.test(wiezPerf) &&
    /activeFlow\.userMutations\.size >= \d+/.test(wiezPerf) &&
    wiezPerf.includes('userSet=${userSetBreakdown(flow)}') &&
    userSetBody.length > 0 &&
    userSetBody.includes('.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))'),
);

const jsThreadMonitor = read('src/perf/jsThreadMonitor.ts');

check(
  'a stall says whether it was one long block or many short ones',
  /worstBlockMs: number;/.test(wiezPerf) &&
    /if \(ms > activeFlow\.worstBlockMs\) activeFlow\.worstBlockMs = ms;/.test(wiezPerf) &&
    wiezPerf.includes('worstBlock=${fmt(flow.worstBlockMs)}ms×${flow.blockEvents}'),
);
check(
  'a stall says how much of it was NOT a React commit',
  /unattributedMs: number;/.test(wiezPerf) &&
    wiezPerf.includes('unattribMs=${fmt(flow.unattributedMs)}') &&
    /export function lastDrainUnattributedMs\(\): number/.test(commitCost) &&
    /lastUnattributedMs = unattributed;/.test(commitCost) &&
    /perfAddBlockedMs\(drift, lastDrainUnattributedMs\(\), gcMs\)/.test(jsThreadMonitor),
);
check(
  'a stall says how much of it was the JS garbage collector, and the heap size',
  /hermesStats\(\)\?\.js_gcTime/.test(jsThreadMonitor) &&
    wiezPerf.includes('`gcMs=${fmt(flow.gcMs)}`') &&
    /heapMB=/.test(wiezPerf),
);
check(
  'a timed-out flow says where it stopped',
  /function furthestStage\(flow: Flow\): string/.test(wiezPerf) &&
    wiezPerf.includes('lastStage=${furthestStage(flow)}'),
);
check(
  'every updateUser call site identifies itself',
  /const updateUser = useCallback\(\(patch: Partial<AuthUser>, source = 'untagged'\)/.test(
    authContext,
  ) &&
    /perfRecordUserMutation\('updateUser:patched:' \+ source\)/.test(authContext) &&
    /perfRecordUserMutation\('updateUser:equivalent:' \+ source\)/.test(authContext),
);
check(
  'no updateUser caller outside AuthContext is left untagged',
  (() => {
    const callers = [
      'app/(auth)/verify-email.tsx',
      'app/(tabs)/catalog/edit-profile.tsx',
      'app/(tabs)/catalog/index.tsx',
      'app/(tabs)/me-edit.tsx',
      'app/(tabs)/me.tsx',
      'app/settings/account-security.tsx',
      'app/settings/sizing.tsx',
      'components/auth/AuthLinkGate.tsx',
      'components/catalog/EditBrandProfileSheet.tsx',
      'components/catalog/OwnerCatalogMediaHeader.tsx',
      'components/profile/GenderPromptSheet.tsx',
    ];
    return callers.every((file) => {
      const body = read(file);
      const calls = body.split('updateUser(').length - 1;
      const tagged = (body.match(/\}, '[^']+'\)/g) || []).length;
      return calls === 0 || tagged >= 1;
    });
  })(),
);
check(
  'the auth-user comparator is a separately testable module',
  /from '@\/src\/auth\/authUserEquality'/.test(authContext) &&
    /isEquivalentAuthUser\(current, selectedUser\)/.test(authContext) &&
    read('package.json').includes('test:auth-user-equality'),
);


check(
  'a focused flow hides the island instead of unmounting it',
  !/hideIslandForFocusedFlow \? null/.test(tabsLayout) &&
    /hidden=\{inStudioIsland \|\| hideIslandForFocusedFlow\}/.test(tabsLayout) &&
    /hidden=\{!inStudioIsland \|\| hideIslandForFocusedFlow\}/.test(tabsLayout) &&
    /hiddenDock: \{\s*display: 'none'/.test(island),
);
check(
  'a hidden dock skips its renders and the Studio dock chips are memoized',
  /prev\.hidden === true && next\.hidden === true/.test(island) &&
    /const ScrollDockButton = React\.memo\(/.test(island) &&
    /handlersRef=\{dockHandlersRef\}/.test(island),
);
check(
  'the Profile chip does not set optimistic React state on press',
  !/predictActiveKey\(/.test(tabsLayout),
);
check(
  'Studio ignores a repeated ROUTE_CHANGED for the same path',
  /message\.path === lastWebPathRef\.current\) break;/.test(studioWebViewSource),
);
check(
  'Notifications is virtualized and warmed before the bell is pressed',
  (() => {
    const screen = read('app/notifications.tsx');
    return (
      /<FlatList/.test(screen) &&
      !/<ScrollView/.test(screen) &&
      /initialNumToRender=\{8\}/.test(screen) &&
      /notificationsListQuery\(user\?\.id\)/.test(screen) &&
      /warmNotificationsList\(userId\)/.test(tabsLayout)
    );
  })(),
);


if (failures.length > 0) {
  console.error(`Perf instrumentation contract FAILED (${failures.length}/${checks}):`);
  failures.forEach((label) => console.error(`  - ${label}`));
  process.exit(1);
}

console.log(`Perf instrumentation contract checks passed. ${checks}/${checks}`);
