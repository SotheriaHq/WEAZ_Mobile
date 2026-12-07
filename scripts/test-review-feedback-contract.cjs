const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function loadReviewFeedback() {
  const output = ts.transpileModule(read('src/features/content-review/reviewFeedback.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(output, {
    module,
    exports: module.exports,
    require: (request) => {
      if (request === '@tanstack/react-query') return { useQuery: () => ({ data: undefined }) };
      if (request === '@/src/api/ContentIntegrityApi') return { contentIntegrityApi: {} };
      return require(request);
    },
  });
  return module.exports;
}

const review = loadReviewFeedback();
const cycle = (status, reasonCode = null, extra = {}) => ({
  id: `s-${status}`,
  entityType: 'DESIGN',
  status,
  reasonCode,
  reasonLabel: reasonCode ? 'Label' : null,
  reasonNote: 'Front view is blurry.',
  submittedAt: '2026-11-09T10:00:00Z',
  reviewedAt: '2026-11-09T11:00:00Z',
  ...extra,
});

assert.equal(review.feedbackFromHistory([]), null);
assert.equal(review.feedbackFromHistory([cycle('IN_REVIEW'), cycle('CHANGES_REQUESTED', 'POOR_IMAGE_QUALITY')]), null);
assert.equal(review.feedbackFromHistory([cycle('APPROVED')]), null);
const changes = review.feedbackFromHistory([cycle('CHANGES_REQUESTED', 'POOR_IMAGE_QUALITY')]);
assert.equal(changes.status, 'CHANGES_REQUESTED');
assert.equal(changes.focus, 'media');
assert.equal(changes.reasonNote, 'Front view is blurry.');
assert.match(changes.guidance, /photos/);
assert.equal(review.feedbackFromHistory([cycle('REJECTED', 'WRONG_CATEGORY_OR_METADATA_MISMATCH')]).focus, 'details');
assert.equal(review.feedbackFromHistory([cycle('CHANGES_REQUESTED', 'UNSAFE_OR_FALSE_CLAIM')]).focus, 'listing');
assert.equal(review.feedbackFromHistory([cycle('CHANGES_REQUESTED', null)]).guidance.length > 0, true, 'a note with no code still guides');

assert.equal(review.submitLabelFor('CHANGES_REQUESTED'), 'Resubmit for review');
assert.equal(review.submitLabelFor('REJECTED'), 'Resubmit for review');
assert.equal(review.submitLabelFor('DRAFT'), 'Create');
assert.equal(review.statusMayCarryFeedback('IN_REVIEW'), false, 'nothing to fix while in review');

const composer = read('app/(tabs)/catalog/create-design/composer.tsx');
assert.match(composer, /useReviewFeedback\(\{ designId: activeDesignId, status: activeDesignStatus \}\)/);
assert.match(composer, /<ReviewFeedbackCard feedback=\{reviewFeedback\} \/>/, 'the notes sit at the top of the editor');
assert.match(composer, /<ReviewFieldHint feedback=\{reviewFeedback\} focus="media" \/>/, 'photo feedback sits on the photos');
assert.match(composer, /<ReviewFieldHint feedback=\{reviewFeedback\} focus="details" \/>/, 'detail feedback sits on the details');
const preview = read('app/(tabs)/catalog/create-design/preview.tsx');
assert.match(preview, /submitLabelFor\(activeDesignStatus\)/, 'the preview submit button is named for what it does');
assert.match(preview, /<ReviewFeedbackCard feedback=\{reviewFeedback\} \/>/, 'the notes are beside the resubmit button');

const routing = read('src/utils/mobileRouting.ts');
for (const type of [
  'CONTENT_SUBMITTED_FOR_REVIEW',
  'CONTENT_RESUBMITTED',
  'CONTENT_CHANGES_REQUESTED',
  'CONTENT_REVIEW_REJECTED',
  'CONTENT_REVIEW_FAILED',
  'CONTENT_PUBLISH_FAILED',
]) {
  assert.match(routing, new RegExp(`CONTENT_REVIEW_EDIT_TYPES = new Set\\(\\[[^\\]]*'${type}'`), `${type} opens the editor`);
}
assert.match(routing, /CONTENT_REVIEW_LIVE_TYPES = new Set\(\['CONTENT_REVIEW_APPROVED', 'CONTENT_PUBLISHED'\]\)/);
{
  const start = routing.indexOf('if (CONTENT_REVIEW_LIVE_TYPES.has(type)) {');
  const end = routing.indexOf('} else {', start);
  assert.ok(start > 0 && end > start, 'the approved/published branch exists');
  const liveBranch = routing.slice(start, end);
  assert.doesNotMatch(liveBranch, /\/products\/\[productId\]/, 'an approved product does not open the shopper product page');
  assert.doesNotMatch(liveBranch, /routeForDesignTarget/, 'an approved design does not open the design viewer');
  assert.match(liveBranch, /routeKey: 'editProduct', productId/, 'an approved product opens in the Studio editor');
  assert.match(liveBranch, /tab: 'Collections',/, 'an approved design opens the content tab');
  assert.match(liveBranch, /visibility: payload\.isPrivate === true \? 'Private' : 'Public'/, 'on its Public or Private shelf');
  assert.match(liveBranch, /highlightDesign: designId/, 'naming the card to highlight');
}

{
  const catalog = read('app/(tabs)/catalog/index.tsx');
  assert.match(catalog, /highlightDesign\?: string \| string\[\];/, 'the catalogue reads the highlight param');
  assert.match(catalog, /router\.setParams\(\{ highlightDesign: undefined \} as never\)/, 'the param is consumed');
  assert.match(catalog, /onTouchStart=\{highlightedDesignId \? clearHighlight : undefined\}/, 'a touch ends the highlight');
  assert.match(catalog, /useFocusEffect\(useCallback\(\(\) => \(\) => setHighlightedDesignId\(null\), \[\]\)\)/, 'leaving ends the highlight');
  assert.match(catalog, /highlightedId=\{highlightedDesignId\}/, 'the grid is told which card');
  const grid = read('components/catalog/CollectionsGrid.tsx');
  assert.match(grid, /\{highlightedId === item\.id \? <HighlightRing \/> : null\}/, 'a sibling ring, so the card never remounts');
  assert.match(grid, /scrollToKey=\{highlightedId\}/, 'the capped grid scrolls to the card');
  const ring = read('components/catalog/HighlightRing.tsx');
  assert.match(ring, /pointerEvents="none"/, 'the ring never takes a touch');
  assert.match(ring, /useReducedMotion\(\)/, 'Reduce Motion holds it steady');
}
assert.match(routing, /pathname: '\/designs\/\[designId\]\/edit', params: \{ designId \}/, 'designs open in the composer');
assert.match(routing, /routeKey: 'editProduct', productId/, 'products open in the Studio product editor');
assert.ok(
  routing.indexOf('CONTENT_REVIEW_EDIT_TYPES.has(type)') < routing.indexOf("if (targetType === 'DESIGN' && targetId)"),
  'the review branch runs before the generic design (shopper view) target',
);

const appText = read('components/ui/AppText.tsx');
assert.match(appText, /\| 'notification'/);
assert.match(appText, /variant === 'notification'\s*\?\s*tokens\.fontFamily\.regular/);
assert.match(appText, /\[tokens\.fontFamily\.regular\]: tokens\.fontFamily\.regularItalic/);
const layout = read('app/_layout.tsx');
assert.match(layout, /Roboto_400Regular_Italic,/, 'the italic face is loaded, not faked');
const notifications = read('app/notifications.tsx');
assert.match(notifications, /<AppText variant="notification" italic accessibilityLabel=/, 'the sentence is italic');
assert.match(notifications, /variant="notificationStrong" italic/, 'the actor is italic too');
assert.match(notifications, /variant="notification" tone="primary" italic/, 'titles are italic');
assert.match(
  notifications,
  /Mark all as read ·\{' '\}\s*<AppText variant="captionBold" tone="primary">\s*\{unreadCount > 99 \? '99\+' : unreadCount\}/,
  'count on the Mark all action, in the system colour',
);
assert.doesNotMatch(notifications, /unreadPill|headerActions/, 'no separate badge or action row');
assert.match(
  notifications,
  /backgroundColor: unread \? theme\.colors\.surface : 'transparent'/,
  'unread rows lift onto theme.colors.surface on both themes',
);
assert.match(
  notifications,
  /borderLeftWidth: unread \? 2 : 0,\s*borderLeftColor: theme\.colors\.primary/,
  'unread rows carry the purposeful 2px brand left indicator rule',
);
assert.doesNotMatch(notifications, /\n {2}content: \{[^}]*paddingHorizontal/, 'the list has no side inset');
assert.doesNotMatch(notifications, /<AppText key=\{key\} variant="bodyBold"/, 'no bold runs in the sentence');

console.log('review feedback contract: all checks passed');
