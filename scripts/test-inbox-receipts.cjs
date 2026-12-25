const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function load(relative, stubs = {}) {
  const mod = { exports: {} };
  const js = ts.transpileModule(read(relative), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInThisContext(`(function(module,exports,require){${js}\n})`)(mod, mod.exports, (id) => {
    if (id in stubs) return stubs[id];
    throw new Error(`Unexpected dependency ${id}`);
  });
  return mod.exports;
}

const receipts = load('src/features/messaging/conversationReceipts.ts');

const row = (threadId, lastMessage) => ({ threadId, lastMessage });
const mine = (id, deliveryStatus) => ({ id, senderUserId: 'me', isMine: true, deliveryStatus });
const theirs = (id) => ({ id, senderUserId: 'them', isMine: false, deliveryStatus: null });

const list = [
  row('a', mine('m-a', 'SENT')),
  row('b', mine('m-b', 'DELIVERED')),
  row('c', theirs('m-c')),
  row('d', null),
  row('e', mine('m-e', 'READ')),
];

assert.equal(receipts.conversationReceiptState(list[0]), 'SENT');
assert.equal(receipts.conversationReceiptState(list[2]), null, 'no tick when the other person sent the last message');
assert.equal(receipts.conversationReceiptState(list[3]), null);

const delivered = receipts.applyConversationDelivered(list, { threadId: 'a', messageIds: ['m-a', 'm-c', 'm-e'] });
assert.equal(delivered[0].lastMessage.deliveryStatus, 'DELIVERED');
assert.equal(delivered[2], list[2], 'someone else’s message is untouched');
assert.equal(delivered[4].lastMessage.deliveryStatus, 'READ', 'delivery never walks a read tick back');
assert.equal(delivered[1], list[1]);

assert.equal(
  receipts.applyConversationDelivered(list, { messageIds: ['older-message'] }),
  list,
  'an older message in the thread does not change the row',
);
assert.equal(receipts.applyConversationDelivered(list, { messageIds: [] }), list);

const read1 = receipts.applyConversationRead(list, { lastReadMessageId: 'm-b', readByUserId: 'them' }, 'me');
assert.equal(read1[1].lastMessage.deliveryStatus, 'READ');
assert.equal(read1[0], list[0]);

assert.equal(
  receipts.applyConversationRead(list, { lastReadMessageId: 'm-b', readByUserId: 'me' }, 'me'),
  list,
  'my own read does not mark my message read',
);
assert.equal(receipts.applyConversationRead(list, { lastReadMessageId: 'm-b', readByUserId: 'them' }, null), list);

const api = read('src/api/MessagingApi.ts');
assert.match(api, /lastMessage: normalizeConversationLastMessage\(source\.lastMessage\)/);
assert.match(api, /isMine && status && DELIVERY_STATUSES\.has\(status\)/);

const inbox = read('app/(tabs)/inbox.tsx');
assert.match(inbox, /onMessageDelivered: handleRealtimeMessageDelivered/);
assert.match(inbox, /onMessageRead: handleRealtimeMessageRead/);
assert.match(inbox, /<MessageReceiptTicks\s+state=\{receipt\}/);

console.log('inbox receipts: ok');

const { isInboxRequestCurrent } = load('src/features/messaging/inboxRequestScope.ts');
const old = { live: true, scope: 1, identity: 'fixture-a' };
assert.equal(isInboxRequestCurrent(old, 1, 'fixture-a'), true);
assert.equal(isInboxRequestCurrent(old, 2, 'fixture-a'), false, 'Same account, replaced session');
assert.equal(isInboxRequestCurrent(old, 1, 'fixture-b'), false, 'Different account');
old.live = false;
assert.equal(isInboxRequestCurrent(old, 1, 'fixture-a'), false, 'Unmounted old tab');
const inbox = read('app/(tabs)/inbox.tsx');
assert.match(inbox, /<InboxContent key=\{JSON\.stringify\(\[status, user\?\.id \?\? null, scope\]\)\}/);
assert.match(inbox, /if \(!current\(\)\) return;\s*cursorRef\.current = response\.endCursor/);
assert.match(inbox, /_authScope: owner\.scope, _securityIdentity: owner\.identity/);
