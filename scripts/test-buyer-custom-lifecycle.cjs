const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const Module = require('node:module');
const file = 'src/features/orders/buyerCustomLifecycle.ts';
const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = new Module(file, module);
loaded._compile(compiled, file);
const { buyerCustomLifecycle, confirmCustomDeliveryAndContinue, completedStandardDeliveryDestination } = loaded.exports;

test('shopper status follows delivery, confirmation, completion and refund', () => {
  assert.equal(buyerCustomLifecycle('READY_FOR_DISPATCH', 'PAID').label, 'Ready for dispatch');
  assert.equal(buyerCustomLifecycle('IN_TRANSIT', 'PAID').label, 'In transit');
  assert.equal(buyerCustomLifecycle('DELIVERED_PENDING_BUYER_CONFIRMATION', 'PAID').label, 'Delivered, awaiting your confirmation');
  assert.equal(buyerCustomLifecycle('COMPLETED', 'PAID').label, 'Completed');
  assert.equal(buyerCustomLifecycle('COMPLETED', 'REFUNDED').label, 'Refunded');
  assert.equal(buyerCustomLifecycle('IN_PRODUCTION','PAID','HELD').label, 'On hold');
});

test('only the verified completed response leaves the detail', async () => {
  let resolve;
  let routes = 0;
  const onComplete = (destination) => {
    assert.deepEqual(destination, { pathname: '/orders', params: { kind: 'custom', status: 'completed' } });
    routes += 1;
  };
  const result = confirmCustomDeliveryAndContinue('order-1', () => new Promise(done => { resolve = done; }), onComplete);
  assert.equal(routes, 0);
  resolve({ id: 'order-1', status: 'COMPLETED' });
  await result;
  await assert.rejects(confirmCustomDeliveryAndContinue('order-1', async () => ({ id: 'order-1', status: 'IN_TRANSIT' }), onComplete));
  assert.equal(routes, 1);
});

test('standard delivery requires the matching server confirmation before returning to completed orders', () => {
  const confirmed = { id: 'order-1', status: 'DELIVERED', buyerConfirmedDeliveryAt: '2026-12-22T13:00:00Z' };
  assert.deepEqual(completedStandardDeliveryDestination('order-1', confirmed), { pathname: '/orders', params: { kind: 'standard', status: 'completed' } });
  assert.throws(() => completedStandardDeliveryDestination('other', confirmed));
  assert.throws(() => completedStandardDeliveryDestination('order-1', { ...confirmed, buyerConfirmedDeliveryAt: null }));
});

const issueFile = 'src/features/orders/buyerCustomIssue.ts';
const issueModule = new Module(issueFile, module);
issueModule._compile(ts.transpileModule(fs.readFileSync(issueFile, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, issueFile);
const { canReportCustomIssue, collectCustomIssuePhotoIds, approvedPhotoType } = issueModule.exports;

test('private report is offered only on paid eligible custom order states and through the exact acceptance deadline', () => {
  const until = '2030-01-02T08:00:00Z';
  const terminal = { status: 'DELIVERED_PENDING_BUYER_CONFIRMATION', paymentStatus: 'PAID', buyerAcceptanceWindowEndsAt: until };
  assert.equal(canReportCustomIssue({ status: 'ACCEPTED', paymentStatus: 'PAID' }), true);
  for (const status of ['QUEUED', 'PENDING_PAYMENT', 'CANCELLED', 'COMPLETED', 'CLOSED']) assert.equal(canReportCustomIssue({ status, paymentStatus: 'PAID' }), false);
  assert.equal(canReportCustomIssue({ status: 'ACCEPTED', paymentStatus: 'PENDING' }), false);
  assert.equal(canReportCustomIssue(terminal, Date.parse(until)), true);
  assert.equal(canReportCustomIssue(terminal, Date.parse(until) + 1), false);
  assert.equal(canReportCustomIssue({ ...terminal, buyerAcceptanceWindowEndsAt: null }, Date.parse(until)), false);
});

test('private evidence requires one to three eligible photos, validates returned IDs, and stops if session changes', async () => {
  const privateId = '064fb7b8-e298-4817-a20b-dbfbb446f8f8';
  const cachedId = 'edc94333-9598-4920-af29-a918c4c084cf';
  assert.equal(approvedPhotoType('image/png'), true);
  assert.equal(approvedPhotoType('image/gif'), false);
  assert.equal(approvedPhotoType('application/pdf'), false);
  assert.deepEqual(await collectCustomIssuePhotoIds([{ id: cachedId }, {}], () => true, async () => privateId), [cachedId, privateId]);
  await assert.rejects(collectCustomIssuePhotoIds([], () => true, async () => privateId), /between one and three/);
  await assert.rejects(collectCustomIssuePhotoIds([{}, {}, {}, {}], () => true, async () => privateId), /between one and three/);
  await assert.rejects(collectCustomIssuePhotoIds([{}], () => true, async () => 'https://example.org/photo.png'), /not confirmed/);
  let accountIsCurrent = true;
  let uploads = 0;
  await assert.rejects(collectCustomIssuePhotoIds([{}, {}], () => accountIsCurrent, async () => {
    uploads += 1;
    accountIsCurrent = false;
    return privateId;
  }), /order or session changed/);
  assert.equal(uploads, 1);
});
