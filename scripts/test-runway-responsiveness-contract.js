const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const failures = [];
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const expectIncludes = (file, value, message) => {
  if (!read(file).includes(value)) failures.push(`${file}: ${message}`);
};
const expectNotMatches = (file, pattern, message) => {
  if (pattern.test(read(file))) failures.push(`${file}: ${message}`);
};
const expectMatches = (file, pattern, message) => {
  if (!pattern.test(read(file))) failures.push(`${file}: ${message}`);
};

const bareProp = (name) => new RegExp(`\\n\\s+${name}\\s*\\n`);

const feedScreen = 'src/features/feed/components/RunwayFeedScreen.tsx';
expectMatches(feedScreen, bareProp('pagingEnabled'), 'vertical feed must use native paging as its single paging owner');
expectNotMatches(feedScreen, /snapToInterval=\{/, 'vertical feed must not combine interval snapping with native paging');
expectNotMatches(feedScreen, bareProp('disableIntervalMomentum'), 'vertical feed must not re-add the boosted/retargeted interval settle');
expectNotMatches(feedScreen, /shouldCorrectJump/, 'momentum end must not teleport multi-page flings');
expectIncludes(feedScreen, 'initialNumToRender={2}', 'first render must mount active + next full-screen rows');
expectIncludes(feedScreen, 'maxToRenderPerBatch={3}', 'row batches must stay bounded');
expectIncludes(feedScreen, 'windowSize={5}', 'render window must keep previous/next pages painted for smooth paging');
expectIncludes(feedScreen, 'removeClippedSubviews={false}', 'full-screen rows must avoid Android clipping flashes');
expectIncludes(feedScreen, 'InteractionManager.runAfterInteractions', 'hydration and analytics must wait for interaction idle');
expectIncludes(feedScreen, 'hydratedCandidates: adjacentItem ? 2 : 1', 'hydration candidates must be bounded to current and next');
expectNotMatches(feedScreen, /for \(let offset = -1; offset <= 2/, 'four-row hydration must not return');

expectIncludes(feedScreen, 'useNativeDriver: true', 'feed scroll offset must be native-driven');
expectIncludes(feedScreen, 'onScroll={handleFeedScroll}', 'feed must publish its scroll offset for the transit scrim');
expectIncludes(feedScreen, 'scrollY={feedScrollY}', 'rows must receive the shared scroll offset');
expectNotMatches(
  feedScreen,
  /Animated\.event\([\s\S]{0,200}listener:/,
  'scroll event must not carry a JS listener on the per-frame path',
);

expectIncludes(feedScreen, 'scrimColor={theme.colors.runwayStage}', 'scrim must match the Runway stage matte in both themes');
expectNotMatches(feedScreen, /scrimColor=\{theme\.colors\.bg\}/, 'scrim must not resolve to the page background');

const feedItem = 'src/features/feed/components/RunwayFeedItem.tsx';
expectIncludes(feedItem, 'runwayTransitCurves', 'transition geometry must stay in the unit-tested pure module');
expectNotMatches(
  feedItem,
  /inputRange:\s*\[/,
  'interpolation ranges must not be hand-rolled in the component — use runwayTransitCurves',
);
expectIncludes(feedItem, 'scrollY.interpolate', 'curves must be driven by scroll position, not by active-page state');
expectMatches(feedItem, /extrapolate:\s*'clamp'/, 'curves must clamp outside the adjacent-page range');
expectIncludes(feedItem, 'pointerEvents="none"', 'scrim must not intercept taps meant for the action rail');
expectIncludes(feedItem, 'pointerEvents="box-none"', 'chrome fade wrapper must stay transparent to touches');
expectMatches(
  feedItem,
  /badgeOverlay\}[\s\S]{0,80}\{actionRail\}[\s\S]{0,80}\{metaOverlay\}/,
  'badge, action rail and meta must share one fade wrapper',
);
expectIncludes(feedItem, 'transform: [{ scale: pageScale }]', 'page recede must be a transform, never a layout change');
expectMatches(feedItem, /height:\s*pageHeight\s*[,}]/, 'row height must be exactly pageHeight');
expectNotMatches(feedItem, /height:\s*pageHeight\s*\*/, 'row height must never be scaled');
expectIncludes(feedItem, 'pageScaleEnabled', 'scale must be suppressible for Reduce Motion');
expectIncludes(feedScreen, 'pageScaleEnabled={pageScaleEnabled}', 'screen must pass the Reduce Motion state to rows');
expectIncludes(feedScreen, 'useReduceMotion()', 'screen must read the OS Reduce Motion setting');

const curves = 'src/features/feed/utils/runwayTransitCurves.ts';
for (const constant of [
  'RUNWAY_PAGE_SCRIM_MAX_OPACITY',
  'SCRIM_MIDPOINT_RATIO',
  'SCRIM_INCOMING_RATIO',
  'RUNWAY_PAGE_SCALE_MIN',
  'CHROME_FADE_END_RATIO',
]) {
  expectIncludes(curves, `export const ${constant}`, `${constant} must stay an exported named constant`);
}
expectNotMatches(curves, /from 'react/, 'transit curves must stay free of React/RN imports so they remain unit-testable');

for (const shim of ['src/features/feed/components/FeedActionRail.tsx', 'src/features/feed/components/FeedMetaOverlay.tsx']) {
  if (fs.existsSync(path.join(root, shim))) {
    failures.push(`${shim}: mis-pointed re-export shim must not come back (components are local to RunwayFeedScreen)`);
  }
}

const carousel = 'src/features/feed/components/FeedMediaCarousel.tsx';
expectIncludes(carousel, 'Math.abs(index - activeIndex) <= 2', 'carousel must mount a bounded window around the active media');
expectIncludes(carousel, 'shouldMountSlide(index, safeActiveIndex, isActive, stableMediaItems.length)', 'angle frames mount through the bounded/eager window');
expectIncludes(carousel, 'if (!isActivePage) return index === activeIndex;', 'inactive vertical pages must mount only their current angle');
expectIncludes(carousel, 'scrollEnabled={isActive}', 'inactive vertical pages must not compete for horizontal pans');
expectNotMatches(carousel, /scrollTo\(\{ x: nextIndex \* width, y: 0, animated: false \}\)/, 'horizontal settle must not visibly correct momentum');
expectIncludes(carousel, 'chromeOpacity', 'carousel must keep accepting the page chrome fade for its dot row');

const chip = 'components/ui/Chip.tsx';
expectIncludes(chip, 'minHeight: 44', 'chip touch frame must meet the 44px target');
expectNotMatches(chip, /pressed\s*\?\s*theme\.colors\.primarySoft/, 'pressed chip must not imitate selected fill');

const tabs = 'app/(tabs)/_layout.tsx';
expectIncludes(tabs, 'subscribeRunwayFirstMediaVisible', 'tab preload must key off first Runway media');
expectIncludes(tabs, "schedulePreloads('first-media-visible'", 'preload must start when first Runway media is visible');
expectIncludes(tabs, "schedulePreloads('early-warm')", 'preload must still warm when Runway media is slow or empty');

if (failures.length) {
  console.error('Runway responsiveness contract failed:');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log('Runway responsiveness contract passed.');
