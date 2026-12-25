const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');
const mobileRoutingPath = path.join(repoRoot, 'src', 'utils', 'mobileRouting.ts');
const notificationRoutingPath = path.join(repoRoot, 'src', 'utils', 'notificationRouting.ts');

function compile(filePath) {
  return ts.transpileModule(fs.readFileSync(filePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      jsx: ts.JsxEmit.React,
    },
    fileName: filePath,
  }).outputText;
}

function loadMobileRouting() {
  const module = { exports: {} };
  const sandbox = {
    module,
    exports: module.exports,
    URL,
    URLSearchParams,
  };

  vm.runInNewContext(compile(mobileRoutingPath), sandbox, { filename: mobileRoutingPath });
  return module.exports;
}

function toJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function main() {
  const {
    buildMessageNotificationRoute,
    buildNotificationFromPushData,
    getMessageNotificationTarget,
    normalizeNotificationContext,
    parseMessageTargetUrl,
    routeForNotification,
  } = loadMobileRouting();

  assert.deepEqual(
    toJson(getMessageNotificationTarget({ type: 'message', threadId: 'thread-1', messageId: 'message-1' })),
    {
      type: 'thread',
      params: {
        threadId: 'thread-1',
        conversationId: 'thread-1',
        messageId: 'message-1',
        orderId: null,
        customOrderId: null,
        brandId: null,
        customerId: null,
        actorUserId: null,
        targetUrl: null,
        designId: null,
        productId: null,
        _hasUnsupportedContext: false,
      },
    },
  );

  assert.equal(
    getMessageNotificationTarget({ notificationType: 'MESSAGE_RECEIVED', conversationId: 'conversation-1' }).params.conversationId,
    'conversation-1',
  );
  assert.equal(
    getMessageNotificationTarget({ type: 'message', messageId: 'message-1' }).params.messageId,
    'message-1',
  );
  assert.equal(
    getMessageNotificationTarget({ type: 'message', orderId: 'order-1' }).params.orderId,
    'order-1',
  );
  assert.equal(
    getMessageNotificationTarget({ type: 'message', customOrderId: 'custom-order-1' }).params.customOrderId,
    'custom-order-1',
  );

  assert.deepEqual(
    toJson(parseMessageTargetUrl('/studio/messages?thread=thread-123&messageId=message-456')),
    {
      threadId: 'thread-123',
      conversationId: 'thread-123',
      messageId: 'message-456',
      orderId: null,
      customOrderId: null,
      brandId: null,
      customerId: null,
      targetUrl: '/studio/messages?thread=thread-123&messageId=message-456',
    },
  );

  assert.deepEqual(
    toJson(parseMessageTargetUrl('/studio?tab=orders&orderId=order-123&openChat=1')),
    {
      threadId: null,
      conversationId: null,
      messageId: null,
      orderId: 'order-123',
      customOrderId: null,
      brandId: null,
      customerId: null,
      targetUrl: '/studio?tab=orders&orderId=order-123&openChat=1',
    },
  );

  assert.equal(
    getMessageNotificationTarget({
      notificationType: 'MESSAGE_RECEIVED',
      targetUrl: '/messages?thread=thread-123&messageId=message-456',
    }).params.threadId,
    'thread-123',
  );
  assert.equal(
    getMessageNotificationTarget({
      notificationType: 'MESSAGE_RECEIVED',
      targetUrl: '/studio?tab=orders&orderId=order-123&openChat=1',
    }).params.orderId,
    'order-123',
  );

  assert.deepEqual(
    toJson(routeForNotification({
      id: 'n-visit',
      type: 'VERIFICATION_VISIT_PROPOSED',
      targetUrl: '/studio/verification',
      payload: { physicalVerificationId: 'pv-1' },
    })),
    { pathname: '/studio', params: { routeKey: 'verification' } },
  );
  assert.deepEqual(
    toJson(routeForNotification({
      id: 'n-approved',
      type: 'VERIFICATION_PHYSICAL_REQUIRED',
      payload: {},
    })),
    { pathname: '/studio', params: { routeKey: 'verification' } },
  );
  assert.equal(
    routeForNotification({
      id: 'n-agent',
      type: 'VERIFICATION_VISIT_ASSIGNED',
      targetUrl: '/admin/verification/visits/pv-1',
      payload: {},
    }),
    '/notifications',
  );

  assert.equal(routeForNotification({
    id: 'n-video-preference', type: 'VERIFICATION_VIDEO_CALL_REQUESTED',
    payload: { physicalVerificationId: 'pv-1' },
  }), '/notifications');
  assert.deepEqual(toJson(routeForNotification({
    id: 'n-brand-confirmed', type: 'VERIFICATION_VISIT_CONFIRMED',
    payload: { physicalVerificationId: 'pv-1', audience: 'BRAND' },
  })), { pathname: '/studio', params: { routeKey: 'verification' } });

  assert.equal(getMessageNotificationTarget({ type: 'message' }).type, 'inbox');
  assert.equal(getMessageNotificationTarget({ type: 'message', designId: 'design-1' }).type, 'unsupported');
  assert.equal(getMessageNotificationTarget({ type: 'message', productId: 'product-1' }).type, 'unsupported');
  assert.equal(getMessageNotificationTarget({ type: 'message', threadId: 'thread-1', designId: 'design-1' }).type, 'thread');

  assert.deepEqual(
    toJson(buildMessageNotificationRoute(getMessageNotificationTarget({ type: 'message', messageId: 'message-1' }))),
    {
      pathname: '/messages/[threadId]',
      params: {
        threadId: 'resolve',
        messageId: 'message-1',
      },
    },
  );

  assert.deepEqual(
    toJson(routeForNotification({
      type: 'MESSAGE_RECEIVED',
      payload: {
        type: 'message',
        threadId: 'thread-1',
        messageId: 'message-1',
      },
      targetUrl: null,
      target: null,
      actor: null,
      subTargetId: null,
    })),
    {
      pathname: '/messages/[threadId]',
      params: {
        threadId: 'thread-1',
        conversationId: 'thread-1',
        messageId: 'message-1',
      },
    },
  );

  assert.equal(
    toJson(routeForNotification({
      type: 'BAG_ITEM_ADDED',
      payload: { targetUrl: '/bag' },
      targetUrl: '/bag',
      target: null,
      actor: null,
      subTargetId: null,
    })),
    '/checkout',
  );

  assert.equal(
    toJson(routeForNotification({
      type: 'BAG_CHECKOUT_REMINDER',
      payload: { itemCount: 2 },
      targetUrl: null,
      target: null,
      actor: null,
      subTargetId: null,
    })),
    '/checkout',
  );

  // The size/fits reminder opens the fittings screen, not the profile it sits
  // on. It shipped as a bare '/profile', so the one thing the notification was
  // about was a further tap away that the notification never named.
  assert.equal(
    toJson(routeForNotification({
      type: 'SIZE_FIT_UPDATE_REMINDER',
      payload: { targetUrl: '/profile?tab=fits' },
      targetUrl: '/profile?tab=fits',
      target: null,
      actor: null,
      subTargetId: null,
    })),
    '/fittings',
  );

  // The neighbouring tab values must keep their own destinations.
  assert.equal(
    toJson(routeForNotification({
      type: 'ORDER_STATUS_CHANGED',
      payload: { targetUrl: '/profile?tab=orders' },
      targetUrl: '/profile?tab=orders',
      target: null,
      actor: null,
      subTargetId: null,
    })),
    '/orders',
  );

  assert.equal(
    toJson(routeForNotification({
      type: 'UNKNOWN_PROFILE_NOTICE',
      payload: { targetUrl: '/profile' },
      targetUrl: '/profile',
      target: null,
      actor: null,
      subTargetId: null,
    })),
    '/(tabs)/me',
  );

  assert.equal(
    toJson(routeForNotification({
      type: 'UNKNOWN',
      payload: {},
      targetUrl: '/bag',
      target: null,
      actor: null,
      subTargetId: null,
    })),
    '/checkout',
  );

  assert.equal(
    normalizeNotificationContext({
      type: 'message',
      actorUserId: 'actor-1',
      targetUrl: '/studio/messages?thread=thread-1',
    }).actorUserId,
    'actor-1',
  );

  const notificationRoutingSource = fs.readFileSync(notificationRoutingPath, 'utf8');
  assert.match(notificationRoutingSource, /pendingNotificationRef\.current = \{ notification, source \}/);
  assert.match(notificationRoutingSource, /pendingNotificationRef\.current = null;\s*void navigateToNotification\(pending\.notification, pending\.source\)/s);
  assert.match(notificationRoutingSource, /resolveOwnedPushNotification\(notification\.id, current, id => NotificationsApi\.getMine\(id, config\)\)/);
  assert.match(notificationRoutingSource, /notification = result\.notification;/);
  // Taps route through the SAME resolver the in-app list uses. The viewer is
  // passed alongside the notification because account-lifecycle types resolve to
  // the viewer's own home, which differs for a brand and a shopper — so this
  // asserts the resolver is used, not the exact arity it is called with.
  assert.match(notificationRoutingSource, /routeForNotification\(\s*notification\s*(?:,[^)]*)?\)/);
  assert.match(notificationRoutingSource, /searchParams\.get\('statusOnly'\) === '1'/);
  assert.match(notificationRoutingSource, /buildNotificationFromPushData\(\{ targetUrl: url \}\)/);

  const verifiedNotice = { type: 'SIGNUP', payload: { action: 'EMAIL_VERIFIED' }, target: null, actor: null };
  for (const viewer of [{ type: 'REGULAR', role: 'User' }, { type: 'BRAND', role: 'User' }]) {
    assert.equal(routeForNotification({ ...verifiedNotice, targetUrl: '/settings?tab=account-security' }, viewer), '/settings/account-security');
    assert.equal(routeForNotification({ ...verifiedNotice, targetUrl: '/' }, viewer), '/settings/account-security');
    assert.equal(routeForNotification(buildNotificationFromPushData({ type: 'SIGNUP', action: 'EMAIL_VERIFIED', targetUrl: '/settings?tab=account-security' }), viewer), '/settings/account-security');
    const profile = viewer.type === 'BRAND' ? '/catalog' : '/(tabs)/me';
    for (const type of ['SIGNUP', 'LOGIN', 'LOGOUT', 'LOGOUT_ALL']) {
      assert.equal(routeForNotification({ ...verifiedNotice, type, payload: {}, targetUrl: '/' }, viewer), profile);
    }
  }
  assert.equal(routeForNotification({ ...verifiedNotice, targetUrl: '/admin' }, { role: 'Admin' }), '/notifications');
  assert.equal(routeForNotification({ ...verifiedNotice, targetUrl: '/' }, { role: 'SuperAdmin' }), '/notifications');
  assert.equal(routeForNotification(buildNotificationFromPushData({ type: 'SIGNUP', action: 'EMAIL_VERIFIED', targetUrl: '/admin' })), '/notifications');

  const paymentNotice = { type: 'PAYMENT_STATUS_UPDATED', payload: { reference: 'TH-UC-fixture-exact', gateway: 'PAYSTACK' }, target: null, actor: null };
  assert.deepEqual(toJson(routeForNotification(paymentNotice)), { pathname: '/payment', params: { reference: 'TH-UC-fixture-exact', gateway: 'PAYSTACK', statusOnly: '1' } });
  assert.deepEqual(toJson(routeForNotification({ ...paymentNotice, payload: {}, targetUrl: '/bag/payment-return?reference=TH-UC-fixture-exact&gateway=PAYSTACK' })), { pathname: '/payment', params: { reference: 'TH-UC-fixture-exact', gateway: 'PAYSTACK', statusOnly: '1' } });
  assert.deepEqual(toJson(routeForNotification({ ...paymentNotice, payload: { reference: '../bad', gateway: 'PAYSTACK' } })), { pathname: '/payment-history' });
  const paymentScreen = fs.readFileSync(path.join(repoRoot, 'src/features/checkout/MobilePaymentScreen.tsx'), 'utf8');
  assert.match(paymentScreen, /const canOpenProvider = Boolean\(approvedProviderUrl\) && !statusOnly/);
  assert.match(paymentScreen, /const shouldAutoOpen = .* && !statusOnly/);
  console.log('Notification routing contract tests passed.');
}

main();
