const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(repoRoot, relative), 'utf8');

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

check('a custom order keeps its cover photo, title and kind in a LIST', () => {
  const api = read('src/api/BuyerOrdersApi.ts');

  assert.match(api, /function readCustomSource/, 'one place resolves the source');
  for (const flat of ['sourceType', 'sourceId', 'sourceTitle', 'sourcePrimaryMediaUrl']) {
    assert.match(
      api,
      new RegExp(`item\\.${flat}\\b`),
      `the flat list field ${flat} is read`,
    );
  }
  assert.match(api, /nested\.primaryMediaUrl/, 'the nested detail field is still read');

  assert.match(api, /const source = readCustomSource\(item\);/);
  assert.match(api, /thumbnail: source\.primaryMediaUrl/);
});

check('an order is a row with a cover, not a card in a stack of cards', () => {
  const row = read('components/orders/OrderListRow.tsx');

  assert.match(row, /order\.thumbnail/, 'the row renders the cover');
  assert.match(row, /StableImage/, 'through the shared image component');

  assert.match(row, /borderBottomWidth: StyleSheet\.hairlineWidth/);
  assert.match(row, /last \? null :|!last\s*\?/, 'the last row leaves the rule off');
  assert.match(row, /variant\?: 'rule' \| 'card'/, 'the two variants are explicit');
  assert.match(row, /isCard/, 'and the card variant is what draws the raised edge');
  assert.doesNotMatch(
    row,
    /^\s*row: \{[^}]*borderRadius/ms,
    'the row itself carries no radius',
  );

  assert.match(row, /measurement\$\{count === 1 \? '' : 's'\}/);

  for (const file of ['app/(tabs)/me.tsx', 'app/orders/index.tsx']) {
    assert.match(read(file), /OrderListRow/, `${file} uses the shared row`);
  }
});

check('orders can be sorted by kind, and searched, on both surfaces', () => {
  const profile = read('app/(tabs)/me.tsx');
  assert.match(profile, /SegmentedTabs/, 'the profile tab has a kind rail');
  assert.match(profile, /orderKindTabs/);
  assert.match(profile, /STANDARD/);
  assert.match(profile, /CUSTOM/);
  assert.match(profile, /orderSearch/, 'and a search');
  assert.match(profile, /const orderMatches = useMemo/);
  assert.match(profile, /useFrameBatchedItems\(orderMatches/);

  const history = read('app/orders/index.tsx');
  assert.match(history, /KIND_FILTERS/);
  assert.match(history, /matchesKindFilter/);
  assert.match(history, /<SegmentedTabs/);
});

check('the status axis is offered once, as counts, with no rounded pills', () => {
  const history = read('app/orders/index.tsx');

  assert.doesNotMatch(history, /STATUS_FILTERS/, 'no second status control');
  assert.doesNotMatch(history, /statusChip|statPill/, 'and no pill styles left behind');

  assert.match(history, /statBand: \{/);
  assert.match(history, /borderLeftWidth: StyleSheet\.hairlineWidth/);
  assert.doesNotMatch(
    history,
    /statBand: \{[^}]*borderRadius/ms,
    'the band has no radius',
  );
});

check('the tab indicator MOVES, and moves on the native driver', () => {
  const tabs = read('components/ui/SegmentedTabs.tsx');
  assert.match(tabs, /useNativeDriver: true/);
  assert.match(tabs, /translateX/);
  assert.match(tabs, /scaleX/);
  assert.doesNotMatch(tabs, /useNativeDriver: false/);
  assert.match(tabs, /placedRef/);
});

check('sending a message does not reload the thread', () => {
  const thread = read('app/messages/[threadId].tsx');

  const dispatchStart = thread.indexOf('const dispatchSend = useCallback');
  const dispatchEnd = thread.indexOf('const handleSend = useCallback');
  assert.ok(dispatchStart > 0 && dispatchEnd > dispatchStart, 'dispatchSend is findable');
  const dispatchSend = thread.slice(dispatchStart, dispatchEnd);

  assert.doesNotMatch(
    dispatchSend,
    /loadThread\(/,
    'a send never refetches the conversation it just added to',
  );
  assert.match(dispatchSend, /nextThreadId !== targetThreadId/);

  assert.doesNotMatch(thread, /!sending &&/, 'no send-in-flight gate on canSend');
  assert.doesNotMatch(thread, /const \[sending, setSending\]/, 'the dead flag is gone');
});

check('the composer is one compact row, and the field has no ring of its own', () => {
  const thread = read('app/messages/[threadId].tsx');

  assert.match(thread, /variant="bare"/);
  assert.match(thread, /density="compact"/);
  assert.match(thread, /composerBar: \{/);

  assert.doesNotMatch(thread, /title="Send"/, 'no "Send" label');
  assert.doesNotMatch(thread, /minWidth: 76/, 'and no slab to hold it');
  assert.match(thread, /<IconButton\s+size=\{44\}/);

  const input = read('components/ui/Input.tsx');
  assert.match(input, /density = 'comfortable'/);
  assert.match(input, /isCompact \? 40 : multiline \? 104 : 52/);
});

check('the thread marks where the day changes', () => {
  const thread = read('app/messages/[threadId].tsx');
  assert.match(thread, /function buildThreadRows/);
  assert.match(thread, /'Yesterday'/);
  assert.match(thread, /'Today'/);
  assert.match(thread, /opensTheDay/);
  assert.match(thread, /data=\{threadRows\}/);
});

check('the inbox shows a photo, not a placeholder, and drops the internal label', () => {
  const inbox = read('app/(tabs)/inbox.tsx');
  assert.match(inbox, /ATTACHMENT_PLACEHOLDER/);
  assert.match(inbox, /'📎 Photo'/);
  assert.doesNotMatch(inbox, /return 'Inquiry';/);
  assert.match(inbox, /Custom #\$\{/);
  assert.match(inbox, /Order #\$\{/);
});

check('a sent message arrives with a delivery status, so the tick renders', () => {
  const service = fs.readFileSync(
    path.join(__dirname, '../../bthreadly/src/messaging/messaging.service.ts'),
    'utf8',
  );
  const sendReturns = service.match(/deliveryStatus: 'SENT' as const/g) ?? [];
  assert.ok(
    sendReturns.length >= 2,
    'both the fresh and the idempotent-replay send responses must carry a status',
  );

  const thread = read('app/messages/[threadId].tsx');
  assert.match(thread, /persisted\.deliveryStatus/);
  assert.match(thread, /deliveryStatus: 'SENT'/);
  assert.match(thread, /mine && item\.deliveryStatus \?/);
});

check('the type scale has a weight ladder and real tracking', () => {
  const tokensSource = read('src/styles/tokens.ts');
  assert.match(tokensSource, /extraBold: 'Roboto_800ExtraBold'/);
  assert.match(tokensSource, /display: \{ size: 32, weight: '800'/);
  assert.match(tokensSource, /letterSpacing: -0\.8/);
  assert.match(tokensSource, /statLabel:.*letterSpacing: 0\.6/);

  const layout = read('app/_layout.tsx');
  assert.match(layout, /Roboto_800ExtraBold/);

  const appText = read('components/ui/AppText.tsx');
  assert.match(appText, /tier\.letterSpacing != null/);
  assert.match(appText, /\[tokens\.fontFamily\.extraBold\]: '800'/);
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
  console.error(`Orders and messaging contract: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`Orders and messaging contract: ${checks.length} checks passed`);
