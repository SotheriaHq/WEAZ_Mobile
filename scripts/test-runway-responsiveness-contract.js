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

// The prop assertions below are anchored to "bare JSX prop on its own line" so
// they describe the actual list config and are not satisfied (or tripped) by the
// same words appearing in the explanatory comments above the props.
const bareProp = (name) => new RegExp(`\n\\s+${name}\\s*\n`);

// `MarketFeedScreen.tsx` is a deprecated re-export shim; the real screen (and the
// only place these props live) is RunwayFeedScreen.
const feedScreen = 'src/features/feed/components/RunwayFeedScreen.tsx';
// Exactly ONE paging owner, and it must be native paging. Interval snapping is
// banned here: `snapToInterval` + `disableIntervalMomentum` on a full-screen page
// is what made the settle accelerate and slam into the target instead of easing
// into it (Android's flingAndSnap adds `(largerOffset - targetOffset) * 10` to the
// fling velocity, and that term is a whole page of travel; iOS retargets off the
// raw finger-lift offset). Do not "restore" them — see the comment on the list.
expectIncludes(feedScreen, 'pagingEnabled={nativeVerticalPaging}', 'Android default vertical paging is platform-native; accessibility fallback remains');
expectIncludes(feedScreen, 'scrollEnabled={!commentsTarget && !metadataOpen && nativeVerticalPaging}', 'touch pager and native paging are mutually exclusive');
expectNotMatches(feedScreen, /snapToInterval=\{/, 'vertical feed must not combine interval snapping with native paging');
expectNotMatches(feedScreen, bareProp('disableIntervalMomentum'), 'vertical feed must not re-add the boosted/retargeted interval settle');
expectNotMatches(feedScreen, /shouldCorrectJump/, 'momentum end must not teleport multi-page flings');
// Two rows on first paint so the next page is already committed when the first
// swipe starts (IG-style). Batches stay small enough that a mid-scroll mount
// cannot rebuild the whole window, but large enough to cover prev/active/next.
expectIncludes(feedScreen, 'initialNumToRender={2}', 'first render must mount active + next full-screen rows');
expectIncludes(feedScreen, 'maxToRenderPerBatch={3}', 'row batches must stay bounded');
expectIncludes(feedScreen, 'windowSize={5}', 'render window must keep previous/next pages painted for smooth paging');
expectIncludes(feedScreen, 'removeClippedSubviews={false}', 'full-screen rows must avoid Android clipping flashes');
expectIncludes(feedScreen, 'InteractionManager.runAfterInteractions', 'hydration and analytics must wait for interaction idle');
expectIncludes(feedScreen, 'hydratedCandidates: adjacentItem ? 2 : 1', 'hydration candidates must be bounded to current and next');
expectNotMatches(feedScreen, /for \(let offset = -1; offset <= 2/, 'four-row hydration must not return');

// Transit scrim: during a swipe both the outgoing and incoming pages sit in the
// viewport at full luminance, with two action rails sliding past each other. The
// scrim interpolates each page's opacity on distance from centre so the outgoing
// page recedes instead of competing. It MUST stay native-driven — a JS-driven
// per-frame scroll listener would put back the bridge traffic the paging work
// removed.
expectIncludes(feedScreen, 'useNativeDriver: true', 'feed scroll offset must be native-driven');
expectIncludes(feedScreen, 'onScroll={handleFeedScroll}', 'feed must publish its scroll offset for the transit scrim');
expectIncludes(feedScreen, 'scrollY={feedScrollY}', 'rows must receive the shared scroll offset');
expectNotMatches(
  feedScreen,
  /Animated\.event\([\s\S]{0,200}listener:/,
  'scroll event must not carry a JS listener on the per-frame path',
);

// The scrim must dissolve pages toward the STAGE matte — scrimming toward
// theme.colors.bg makes the light theme brighten at the midpoint of every swipe,
// which is the fatigue this work exists to remove.
//
// This asserted the literal `tokens.themes.dark.colors.bg`, from when the stage
// was pinned deep-black in both themes. The stage has since become a themed
// token of its own (`runwayStage`: #E9EEF5 light / #080A0F dark), so the literal
// assertion had been failing permanently and therefore guarding nothing. The
// invariant it was written to protect is unchanged and is what is checked now:
// scrim to the stage, never to the page background.
expectIncludes(feedScreen, 'scrimColor={theme.colors.runwayStage}', 'scrim must match the Runway stage matte in both themes');
expectNotMatches(feedScreen, /scrimColor=\{theme\.colors\.bg\}/, 'scrim must not resolve to the page background');

// Geometry itself is NOT asserted here. The curves live in a pure module and are
// covered behaviourally by `npm run test:runway-transit-curves`, which evaluates
// them at real scroll offsets. What is asserted below are the things a unit test
// genuinely cannot see: that the component keeps binding to the native scroll
// value, and that the render tree stays shaped the way the design requires.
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
// The scrim has to be the LAST child or it stops covering the chrome, and the
// chrome wrapper has to wrap all three overlays or the rails keep competing.
expectMatches(
  feedItem,
  /badgeOverlay\}[\s\S]{0,80}\{actionRail\}[\s\S]{0,80}\{metaOverlay\}/,
  'badge, action rail and meta must share one fade wrapper',
);
// Scale must stay a transform: row height feeds getItemLayout and native paging,
// so any layout-affecting recede desynchronises paging from row geometry.
expectIncludes(feedItem, 'transform: [{ scale: pageScale }]', 'page recede must be a transform, never a layout change');
expectMatches(feedItem, /height:\s*pageHeight\s*[,}]/, 'row height must be exactly pageHeight');
expectNotMatches(feedItem, /height:\s*pageHeight\s*\*/, 'row height must never be scaled');
// Reduce Motion suppresses the scale only. If the component stops accepting the
// flag, the accessibility path silently dies.
expectIncludes(feedItem, 'pageScaleEnabled', 'scale must be suppressible for Reduce Motion');
expectIncludes(feedScreen, 'pageScaleEnabled={pageScaleEnabled}', 'screen must pass the Reduce Motion state to rows');
expectIncludes(feedScreen, 'useReduceMotion()', 'screen must read the OS Reduce Motion setting');

// The pure module is the single source of truth for every tuning knob.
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

// These two files used to re-export the whole RunwayFeedScreen under component
// names, so importing one silently pulled in the entire feed screen.
for (const shim of ['src/features/feed/components/FeedActionRail.tsx', 'src/features/feed/components/FeedMetaOverlay.tsx']) {
  if (fs.existsSync(path.join(root, shim))) {
    failures.push(`${shim}: mis-pointed re-export shim must not come back (components are local to RunwayFeedScreen)`);
  }
}

const carousel = 'src/features/feed/components/FeedMediaCarousel.tsx';
expectIncludes('src/features/feed/utils/runwayPagerPhysics.ts', 'Math.abs(index - activeIndex) <= 1', 'active angle media window is bounded');
// Every angle of the page being viewed mounts (<= 6 angles) so a swipe never
// lands on an unmounted slide; inactive pages still mount only their angle.
expectIncludes(carousel, 'shouldMountRunwayAngle(index, safeActiveIndex, isActive)', 'angle frames mount through the bounded/eager window');
expectIncludes('src/features/feed/utils/runwayPagerPhysics.ts', ': index === activeIndex', 'inactive vertical pages mount only selected angle');
expectIncludes(carousel, 'scrollEnabled={isActive && nativePagingFallback}', 'inactive vertical pages must not compete for horizontal pans');
expectNotMatches(carousel, /scrollTo\(\{ x: nextIndex \* width, y: 0, animated: false \}\)/, 'horizontal settle must not visibly correct momentum');
// The dot row is the only overlay outside the page's chrome layer. It must keep
// receiving the fade explicitly, or it silently becomes the brightest moving
// element mid-swipe while every other overlay dims.
expectIncludes(carousel, 'chromeOpacity', 'carousel must keep accepting the page chrome fade for its dot row');

const chip = 'components/ui/Chip.tsx';
expectIncludes(chip, 'minHeight: 44', 'chip touch frame must meet the 44px target');
expectNotMatches(chip, /pressed\s*\?\s*theme\.colors\.primarySoft/, 'pressed chip must not imitate selected fill');

const tabs = 'app/(tabs)/_layout.tsx';
expectIncludes(tabs, 'subscribeRunwayFirstMediaVisible', 'tab preload must key off first Runway media');
// Preload deliberately no longer gates on InteractionManager: Runway carousels keep
// interactions busy, so runAfterInteractions delayed warming by seconds and left
// Market/Catalog/Me cold (the "tap and wait ~3s" complaint). The contract is now
// first-media-driven with an early-warm fallback, both observable in navDevLog.
expectIncludes(tabs, "schedulePreloads('first-media-visible'", 'preload must start when first Runway media is visible');
expectIncludes(tabs, "schedulePreloads('early-warm')", 'preload must still warm when Runway media is slow or empty');

const threadAction = 'components/catalog/ThreadRailAction.tsx';
expectIncludes(threadAction, 'numberOfLines={1} adjustsFontSizeToFit', 'Thread count and noun must fit on one scalable line');
expectIncludes(threadAction, '{countLabel}', 'Thread count must render as the full label supplied by the feed');
expectNotMatches(threadAction, /countLabel\.(value|caption)/, 'Thread count must never stack in separate text nodes');
expectIncludes(threadAction, "fontVariant: ['tabular-nums']", 'Thread digits should be stable');
expectIncludes(threadAction, 'accessibilityValue={{ text: countLabel }}', 'Screen readers must get the live Thread count from the existing button');
expectNotMatches(threadAction, /<Animated\.View style=\{styles\.countBlock/, 'Thread count must not animate');
expectIncludes(threadAction, 'Math.round(turns.value) + (threaded ? 1 : -1)', 'Only the spool winds in either direction');

expectIncludes(feedScreen, 'surface="bare"', 'Runway bag uses only its glyph');
expectIncludes(feedScreen, 'animated={!reduceMotion && active && !ordersOff}', 'Runway bag respects reduced motion, active page and order availability');
expectIncludes(feedScreen, 'style={styles.railBagButton} accessibilityRole="button"', 'Runway bare bag preserves accessible touch target');
expectIncludes(feedScreen, 'style={[styles.railCommentsLabel, { textShadowColor: railTextHalo(scheme) }]}', 'Comments label gets a readable centered slot and scheme-specific halo');
expectIncludes(feedScreen, '        stacked\n        onPress={handleThreadActionPress}', 'Runway count belongs below its thread emoji');
expectIncludes(threadAction, 'style={stacked ? styles.countBlockStacked : styles.countBlock}', 'Other placements keep their original styling');
expectIncludes(threadAction, 'stacked ? styles.bareDisc : styles.disc', 'Only the Runway Thread glyph is bare');
expectMatches(threadAction, /\{!stacked \? \([\s\S]{0,350}<LiquidGlassFill/, 'Non-Runway thread glass is preserved but never on stacked Runway thread');
expectNotMatches(feedScreen, /<IconButton\b/, 'Clip and comments must not render generic glass button plates');
expectIncludes(feedScreen, 'accessibilityState={{ selected: saved, disabled: busy, busy }}', 'Clip preserves selected, disabled and busy accessibility');
expectIncludes(feedScreen, 'accessibilityLabel={`Open ${comments}`}', 'Comments exposes full count in the action label');
expectMatches(feedScreen, /railBareButton: \{\s*width: 44,\s*height: 44,[\s\S]{0,140}backgroundColor: 'transparent'/, 'Bare actions keep 44pt target with transparent surface');
expectIncludes(feedScreen, "scheme === 'dark' ? tokens.scrim(0.95) : tokens.themes.light.colors.textInverse", 'Rail label halo contrasts in both schemes');
const commentsSection = read(feedScreen).split('const FeedCommentsAction =')[1].split('const FeedActionRail =')[0];
if (/numberOfLines=\{|ellipsizeMode=/.test(commentsSection)) failures.push('Comments count must wrap rather than truncate');
if (!commentsSection.includes('tone="default"')) failures.push('Comments uses active scheme readable text instead of inverse white on light stage');
expectIncludes(threadAction, "countStacked: {\n    width: 68,\n    textAlign: 'center'", 'Stacked thread label is centered in a fixed slot');
expectNotMatches('components/ui/BagPulseIcon.tsx', /styles\.ring|ringOpacity/, 'No bag glyph paints a ring');
const ts = require('typescript');
const helper = 'src/features/feed/utils/runwayRefreshPolicy.ts';
const compiled = ts.transpileModule(read(helper), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const policy = { exports: {} };
new Function('exports', 'module', compiled)(policy.exports, policy);
const { deepStrictEqual, strictEqual } = require('node:assert');
const { feedSkeletonPhase, reconcileFeedItems, mergeRunwayRefreshIntent } = policy.exports;
const railActionsSource = read(feedScreen).split('const FeedSaveLookAction =')[1].split('const FeedActionRail =')[0];
const railActionsCompiled = ts.transpileModule('const FeedSaveLookAction =' + railActionsSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
}).outputText;
let railScheme = 'light';
const makeElement = (type, props, ...children) => ({ type, props: props || {}, children });
const mockReact = { memo: component => component, createElement: makeElement };
const mockStyles = { railItem: 'railItem', railBareButton: 'railBareButton', railBarePressed: 'railBarePressed', railBareDisabled: 'railBareDisabled', railCountLabel: 'railCountLabel', railCommentsLabel: 'railCommentsLabel' };
const railActions = new Function('React','useTheme','useAruMicroBounce','useCallback','View','QuickPressable','Reanimated','AruIcon','AppText','styles','railTextHalo','clipActionLabel',
  railActionsCompiled + '\nreturn { FeedSaveLookAction, FeedCommentsAction };')(
  mockReact, () => ({ scheme: railScheme }), () => ({ animatedStyle: {}, triggerBounce: () => {} }), fn => fn, 'View', 'QuickPressable', { View: 'AnimatedView' }, 'AruIcon', 'AppText', mockStyles,
  scheme => scheme === 'dark' ? 'dark-halo' : 'light-halo', saved => saved ? 'Clipped' : 'Clip',
);
for (const scheme of ['light', 'dark']) {
  railScheme = scheme;
  let calls = 0;
  const label = '12.5K comments';
  const commentsTree = railActions.FeedCommentsAction({ comments: label, onPress: () => { calls += 1; } });
  const [commentButton, commentText] = commentsTree.children;
  strictEqual(commentButton.type, 'QuickPressable');
  strictEqual(commentButton.props.accessibilityLabel, 'Open ' + label);
  strictEqual(commentText.children[0], label);
  strictEqual(commentText.props.tone, 'default');
  strictEqual(commentText.props.numberOfLines, undefined);
  strictEqual(commentText.props.style[1].textShadowColor, scheme + '-halo');
  commentButton.props.onPress();
  strictEqual(calls, 1);
  const item = { id: 'synthetic' };
  for (const saved of [false, true]) {
    const clipTree = railActions.FeedSaveLookAction({item, saved, busy: true, onPress: received => { strictEqual(received, item); calls += 1; }});
    const [clipButton, clipText] = clipTree.children;
    strictEqual(clipButton.type, 'QuickPressable');
    strictEqual(clipButton.props.disabled, true);
    strictEqual(clipButton.props.accessibilityState.selected, saved);
    strictEqual(clipButton.children[0].children[0].props.active, saved);
    strictEqual(clipText.children[0], saved ? 'Clipped' : 'Clip');
  }
  const enabled = railActions.FeedSaveLookAction({item, saved: false, busy: false, onPress: received => { strictEqual(received, item); calls += 1; }});
  enabled.children[0].props.onPress();
  strictEqual(calls, 2);
}
expectIncludes(feedScreen, 'style={[styles.alwaysPrice, { bottom: bottomClearance + tokens.spacing.sm }]}', 'Price lives outside the hidden detail overlay');
expectIncludes(feedScreen, 'description={item.collectionDescription ?? item.description}', 'Detail overlay retains description');
expectIncludes(feedScreen, 'tags={item.tags}', 'Detail overlay retains tags');
const feedSource = read(feedScreen);
const priceStart = feedSource.indexOf('const formatFeedPrice =');
const priceEnd = feedSource.indexOf('\n};', priceStart) + 3;
const priceSource = feedSource.slice(priceStart, priceEnd);
const priceCompiled = ts.transpileModule(priceSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const formatPriceFixture = new Function('formatFeedAmount', priceCompiled + '\nreturn formatFeedPrice;')(n => String(n));
strictEqual(formatPriceFixture({ minPrice: 0, maxPrice: NaN }), null);
strictEqual(formatPriceFixture({ minPrice: 1000, maxPrice: 1000 }), '1000');
strictEqual(formatPriceFixture({ minPrice: 1000, maxPrice: 2000 }), '1000 – 2000');
strictEqual(formatPriceFixture({ minPrice: 1000 }), 'From 1000');
strictEqual(formatPriceFixture({ maxPrice: 2000 }), 'Up to 2000');
strictEqual(formatPriceFixture({ minPrice: 1000, maxPrice: 2000, saleMinPrice: 500, saleMaxPrice: 800 }), '500 – 800');
strictEqual(formatPriceFixture({ minPrice: 2000, maxPrice: 1000 }), null);
strictEqual(formatPriceFixture({ minPrice: 1000, maxPrice: 1000, saleMinPrice: 500, saleMaxPrice: 800, saleEndAt: '2000-01-01T00:00:00Z' }), '1000');
strictEqual(feedSkeletonPhase(false, false), 'hidden', 'warm mount never paints a skeleton');
strictEqual(feedSkeletonPhase(false, true), 'block', 'cold mount shows one skeleton');
strictEqual(feedSkeletonPhase(true, false), 'fade', 'only a genuine blocking skeleton can fade out');
const previous = ['a', 'b', 'c'].map(id => ({ id }));
const incoming = ['d', 'b', 'a'].map(id => ({ id }));
deepStrictEqual(reconcileFeedItems(previous, incoming, 1, 'dirty').map(item => item.id), ['a', 'b', 'd']);
strictEqual(reconcileFeedItems(previous, incoming, 1, 'dirty')[1], previous[1], 'preserve the active row object');
strictEqual(reconcileFeedItems(previous, incoming, 1, 'pull'), incoming, 'deliberate pull may reorder');
strictEqual(reconcileFeedItems([], incoming, 0, 'initial'), incoming, 'cold feed uses network ordering');
strictEqual(mergeRunwayRefreshIntent('initial', 'dirty'), 'dirty');
strictEqual(mergeRunwayRefreshIntent('dirty', 'pull'), 'pull');
strictEqual(mergeRunwayRefreshIntent('pull', 'dirty'), 'pull');
expectIncludes(feedScreen, "void loadFirstPage('dirty');", 'dirty focus uses the silent refresh branch');
expectIncludes(feedScreen, "() => loadFirstPage('pull')", 'pull keeps its deliberate refresh branch');
expectIncludes(feedScreen, 'existing?.scope === requestScope', 'same-scope requests join one flight');
expectIncludes(feedScreen, 'generation !== cursorGeneration.current', 'pagination cannot attach results to a replaced first page');
expectIncludes(feedScreen, '<RunwayFeedSession key={viewerKey}', 'viewer transitions cannot retain previous feed state');

if (failures.length) {
  console.error('Runway responsiveness contract failed:');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log('Runway responsiveness contract passed.');
