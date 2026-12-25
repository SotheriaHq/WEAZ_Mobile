const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

const webview = read('app/(tabs)/studio/webview.tsx');
const tabLayout = read('app/(tabs)/_layout.tsx');
const studioLayout = read('app/(tabs)/studio/_layout.tsx');
const studioRoutes = read('src/features/studio/studioRoutes.ts');
const studioNav = read('src/features/studio/studioNavController.ts');
const islandConfig = read('src/navigation/nativeIslandConfig.ts');
const island = read('components/navigation/NativeIslandBottomNav.tsx');

assert.match(
  studioNav,
  /export function requestStudioInPlaceNav/,
  'Studio island hops must have a WebView injector that does not go through Expo Router.',
);
assert.match(
  tabLayout,
  /requestStudioInPlaceNav/,
  'The Studio dock must call the in-place injector on chip press.',
);
const visibleHop = tabLayout.slice(tabLayout.indexOf('if (injected && onStudioWebView)'), tabLayout.indexOf('if (injected) {', tabLayout.indexOf('if (injected && onStudioWebView)')));
assert.ok(visibleHop.includes("releaseNavigationLock('studio_in_place')"));
assert.doesNotMatch(visibleHop, /router\.setParams|router\.navigate|router\.push/, 'Injection acceptance alone cannot select the target');
assert.match(webview, /if \(isFocusedRef\.current\) router\.setParams\(report as never\)/, 'Trusted visible WebView route report updates native chrome');
assert.match(webview, /acknowledged === signature \|\| Date\.now\(\) - lastInjectedAtRef\.current < 2_000/, 'Unconfirmed routes can be explicitly retried after the dedupe period');

assert.doesNotMatch(
  webview,
  /location\.assign\(/,
  'Studio in-place navigation must never fall back to location.assign (full document reload).',
);
assert.match(
  webview,
  /__WIEZ_STUDIO_NAV_GO__/,
  'The WebView must install a durable GO dispatcher that queues until the SPA bridge exists.',
);
assert.match(
  webview,
  /__WIEZ_STUDIO_NAV_PENDING__/,
  'Hops that beat React hydration must queue on __WIEZ_STUDIO_NAV_PENDING__.',
);
assert.match(
  webview,
  /registerStudioInPlaceHandler/,
  'The WebView screen must register its injector for the island to call.',
);
// The WebView remounts only on an explicit retry or an account/brand scope
// change (a different workspace must not reuse the old document). The handoff
// URL is never part of the key, so a URL change alone cannot remount it.
const webviewKeyMatch = /key=\{(`\$\{studioScope\}:\$\{retryKey\}`|String\(retryKey\))\}/.exec(webview);
assert.ok(webviewKeyMatch, 'The WebView instance must be keyed by retry (and workspace scope) only.');
assert.doesNotMatch(
  webviewKeyMatch[1],
  /url|uri|handoff|source/i,
  'The WebView instance must not remount when the handoff URL string changes.',
);

assert.match(
  studioRoutes,
  /reviews:\s*\{[\s\S]*path:\s*'\/studio\?tab=reviews'/,
  'Reviews must be a valid Studio route. Missing it put the whole WebView into the error overlay.',
);
assert.match(
  studioRoutes,
  /path:\s*'\/studio\?tab=store'/,
  'Store island hops must stay on StudioHome (?tab=store), not remount /studio/store.',
);
assert.match(
  islandConfig,
  /reviews:\s*STUDIO_ISLAND_KEYS\.reviews/,
  'The Studio dock Reviews chip must map onto the reviews section.',
);

assert.match(
  studioLayout,
  /dangerouslySingular=\{\(\) => 'studio-webview'\}/,
  'The Studio WebView stack screen must be singular so Finance→Store cannot push a second WebView.',
);
assert.match(
  studioLayout,
  /animation:\s*'none'/,
  'WebView island hops must not slide as if they were a new stack screen.',
);

assert.match(
  island,
  /const TAP_SLOP_PX = 8/,
  'The scrolling Studio dock needs a movement slop so a swipe is not a tap.',
);
assert.match(
  island,
  /maxDistance: SCROLL_DOCK_HOLD_SLOP_PX,/,
  'A scroll that starts on a chip must fail the hold before it navigates.',
);
assert.match(
  island,
  /useCompetingGestures\(hold, tap\)/,
  'The scrolling dock commits a tap only after the gesture stays inside the slop.',
);
assert.doesNotMatch(
  island,
  /commitAfterPaint/,
  'The pill must not paint a frame ahead of the route. That left Me lit on Runway.',
);
assert.match(
  tabLayout,
  /Run in the tap turn/,
  'Island routes run in the tap turn, not after a frame.',
);
assert.doesNotMatch(
  tabLayout,
  /nextTabsToWarm = isBrand/,
  'Preloading Me, Inbox, and Charts under a live Runway stalled the tap.',
);
assert.doesNotMatch(
  island,
  /onPressIn=\{item\.disabled \? undefined : \(\) => handleItemPressIn\(item\)\}/,
  'Touch-down must not route by itself. That fires at the start of a swipe.',
);

console.log('Studio navigation latency contract checks passed.');
