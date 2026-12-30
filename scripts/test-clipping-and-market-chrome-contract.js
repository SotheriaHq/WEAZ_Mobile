/**
 * Clipping vocabulary, market chrome, and the island's active state.
 *
 * Three things that are cheap to regress because each one is a handful of
 * strings spread over a dozen screens:
 *
 *  - "save" had four names (Save / Saved / Save look / Saved Looks) and a heart
 *    glyph that meant "like". One vocabulary now lives in `src/constants/clipping.ts`
 *    and every surface reads it.
 *  - a market row is a heading and a way out. Subtitles written for whoever
 *    tuned the ranking, and "see more" dressed as a button, both came back
 *    once already.
 *  - the island's selection stays highlight-free with stable geometry and
 *    transform-only active feedback.
 *
 * Reads the screens as source: none of this can run under Node.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(repoRoot, relative), 'utf8');

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

check('one clip vocabulary, and every surface reads it', () => {
  const constants = read('src/constants/clipping.ts');
  for (const token of [
    'CLIP_LABEL',
    'CLIPPED_LABEL',
    'UNCLIP_LABEL',
    'CLIPS_TAB_LABEL',
    'clipActionLabel',
    'clipAccessibilityLabel',
  ]) {
    assert.match(constants, new RegExp(`export const ${token}\\b`), `${token} is the shared name`);
  }

  for (const file of [
    'app/(tabs)/me.tsx',
    'components/commerce/UnifiedProductCard.tsx',
    'src/features/feed/components/RunwayFeedScreen.tsx',
    'src/features/market/components/MarketCommerceViewer.tsx',
    'src/features/market/components/CollectionCommerceViewer.tsx',
  ]) {
    assert.match(read(file), /constants\/clipping/, `${file} reads the shared vocabulary`);
  }
});

check('clip does not collide with the hashtag vocabulary', () => {
  // The reason this is not called "tag": `tags` means hashtags everywhere in
  // this codebase, and a second meaning would cost a reader a beat every time.
  const constants = read('src/constants/clipping.ts');
  assert.doesNotMatch(constants, /TAG_|tagAction/, 'no tag-named export survives');
});

check('no surface still says Saved Looks or Save look', () => {
  const surfaces = [
    'app/(tabs)/me.tsx',
    'src/features/feed/components/RunwayFeedScreen.tsx',
    'src/features/market/components/MarketCommerceViewer.tsx',
  ];
  for (const file of surfaces) {
    const source = read(file);
    assert.doesNotMatch(source, /'Saved Looks'|Saved to Saved Looks|Remove from Saved Looks/, `${file} still says Saved Looks`);
    assert.doesNotMatch(source, /'Save look'/, `${file} still says Save look`);
  }
});

check('the clip control keeps one canonical stateful glyph on a transparent surface', () => {
  const card = read('components/commerce/UnifiedProductCard.tsx');
  const renderer = read('components/icons/AruIcon.tsx');
  const registry = read('src/icons/aruIconRegistry.ts');
  const definition = read('src/icons/definitions/clip.ts');
  const gradients = read('src/icons/sharedGradients.ts');
  const iconTypes = read('src/icons/aruIconTypes.ts');

  // The owner's current highlight-free treatment keeps the surface clear.
  // State is carried by the same vector's canonical neutral/active ink,
  // accessibility state and micro-feedback, not a filled button or a new glyph.
  assert.match(card, /<AruIcon\s+name="clip"[\s\S]*active=\{favorite\}/, 'one canonical ARU clip shape across both states');
  assert.doesNotMatch(card, /CLIP_EMOJI/, 'platform CLIP_EMOJI literal retired in favor of AruIcon clip');
  assert.doesNotMatch(card, /FAVORITE_EMPTY_ICON/, 'no second glyph for the empty state');
  assert.doesNotMatch(card, /CLIPPED_EMOJI/, 'the second glyph is retired');
  assert.match(card, /styles\.favoriteButton,\s*\{ backgroundColor: 'transparent', borderWidth: 0 \}/, 'clip control has no background highlight or border');
  assert.doesNotMatch(card, /favorite\s*\n?\s*\?\s*\{ backgroundColor:/, 'clip state must not paint a separate filled button');
  assert.match(card, /accessibilityState=\{\{selected: favorite, disabled: favoriteBusy\}\}/);
  assert.match(card, /accessibilityLabel=\{favoriteAccessibilityLabel \?\? clipAccessibilityLabel\(favorite\)\}/);
  assert.match(card, /clipBounce\.triggerBounce\(\);/);
  assert.match(registry, /'clip': clipIconDef/);
  assert.match(definition, /"stroke": \[\s*"slate100",\s*"purple400",\s*"slate100",\s*"purple300"\s*\]/, 'same canonical clip vector has distinct neutral and purple active ink in each theme');
  assert.match(gradients, /color: \['slate400', 'purplePrimary', 'slate400', 'purple600'\]/, 'shared stateful gradient preserves distinct active paint');
  assert.match(iconTypes, /token\[\(mode === 'dark' \? 2 : 0\) \+ \(active \? 1 : 0\)\]/, 'renderer state selects the correct theme and activity token');
  assert.match(renderer, /resolveIconColor\(p\.stroke, mode, active, gradientIdMap\)/);
  assert.doesNotMatch(card, /0x2764/, 'no heart glyph');
  assert.doesNotMatch(card, /0x1f90d/, 'no white-heart glyph');

  const constants = read('src/constants/clipping.ts');
  assert.doesNotMatch(constants, /CLIPPED_EMOJI/, 'no second clip glyph is exported');
});

check('clipping a design sends only the two fields /saved declares', () => {
  /*
    The backend validates this body with `forbidNonWhitelisted: true`, so an
    extra property is a 400 rather than a key the server ignores. The legacy
    mapper returns `legacyCollectionId` on the DESIGN branch, which is the
    branch the Runway uses — so every clip from the feed was rejected while
    collections and products were fine.
  */
  const api = read('src/api/SavedItemsApi.ts');
  assert.match(api, /toSavedItemRequest\(legacyTarget\)/, 'the payload is narrowed before it is sent');

  const target = read('src/features/catalog/catalogTarget.ts');
  assert.match(
    target,
    /export function toSavedItemRequest[\s\S]*?return \{ targetType: target\.targetType, targetId: target\.targetId \};/,
    'the request carries targetType and targetId only',
  );
});


check('see more and going back are links, never buttons', () => {
  const link = read('components/ui/InlineNavLink.tsx');
  assert.match(link, /fontStyle: 'italic'/, 'italic is the signal');
  assert.match(link, /tone=\{disabled \? 'disabled' : 'primary'\}/, 'system colour');
  assert.match(link, /accessibilityRole="link"/);

  for (const file of [
    'src/features/market/components/CollectionCommerceViewer.tsx',
    'src/features/market/components/CollectionGalleryViewer.tsx',
    'app/(tabs)/me.tsx',
  ]) {
    const source = read(file);
    assert.doesNotMatch(source, /title="Back to /, `${file} still wraps a way back in a Button`);
    assert.match(source, /<BackLink/, `${file} uses the pointer link`);
  }
});

/*
  Selection is highlight-free in both themes. Stable chip geometry, UI-thread
  glyph scale and immediate route acknowledgement remain the protected rules.
*/
check('the island active chip stays transparent and scales without a layout change', () => {
  const island = read('components/navigation/NativeIslandBottomNav.tsx');
  const tokens = read('src/styles/tokens.ts');

  assert.match(island, /backgroundColor: activeGlass/, 'the chip uses the canonical selection surface token');
  assert.doesNotMatch(island, /borderColor: isActive/, 'no ring is drawn on focus');
  assert.doesNotMatch(island, /borderWidth: 1,\s*\n\s*borderColor: 'transparent'/, 'the chip border is absent entirely');

  const glassValues = tokens.match(/navActiveGlass: '([^']+)'/g) ?? [];
  const surfaceValues = tokens.match(/navActiveSurface: '([^']+)'/g) ?? [];
  assert.deepEqual(glassValues, ["navActiveGlass: 'transparent'", "navActiveGlass: 'transparent'"], 'both theme glass tokens are fully clear');
  assert.deepEqual(surfaceValues, ["navActiveSurface: 'transparent'", "navActiveSurface: 'transparent'"], 'both theme selection surfaces are fully clear');

  // The box may not change on focus: that is what blanks the glyph on Android.
  assert.doesNotMatch(island, /borderWidth: focused/, 'border width must not depend on focus');
  assert.doesNotMatch(island, /fontSize: isActive|fontSize: focused/, 'the glyph scales by transform, never by font size');
  assert.match(island, /scale: isActive \? ACTIVE_GLYPH_SCALE : 1 \}/, 'the active glyph scales on the UI thread');
});

check('every island state lands at once, off the JS thread', () => {
  const island = read('components/navigation/NativeIslandBottomNav.tsx');
  // Owner, 30 Nov 2026: the eased chip states plus the gliding droplet read as
  // shaky, so the animation was removed. The fill, the glyph opacity, the glyph
  // scale and both label tones all switch on the first frame after touch-down.
  assert.doesNotMatch(island, /withTiming\(|withSpring\(|ACTIVE_TRANSITION|INDICATOR_SPRING/, 'no eased or sprung island state');
  // Inside worklets, so none of it can be delayed by render pressure — and
  // none of it adds any.
  assert.doesNotMatch(island, /Animated\.timing\(/, 'no JS-driven animation in the dock');
});



let failed = 0;
for (const { name, fn } of checks) {
  try {
    fn();
  } catch (error) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${String(error && error.message).split('\n')[0]}`);
  }
}
if (failed) {
  console.error(`Clipping and market chrome contract: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`Clipping and market chrome contract: ${checks.length} checks passed`);
