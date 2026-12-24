const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const read = path => fs.readFileSync(path, 'utf8');

test('notification count has reserved inline space, no offset or duplicate accessible text', () => {
  const source = read('components/navigation/NotificationCount.tsx');
  assert.match(source, /width: 30, flexShrink: 0/);
  assert.match(source, /count > 99 \? '99\+' : count/);
  assert.match(source, /\$\{label\}, \$\{count\} unread/);
  assert.match(source, /importantForAccessibility="no-hide-descendants"/);
  assert.doesNotMatch(source, /position:\s*['"]absolute/);
});
test('all three actual native bell surfaces use the same inline count with full accessible name', () => {
  const runway = read('src/features/feed/components/RunwayFeedScreen.tsx');
  const me = read('app/(tabs)/me.tsx');
  const catalog = read('components/catalog/BrandProfileHeader.tsx');
  for (const source of [runway, me]) {
    assert.match(source, /accessibilityLabel=\{notificationCountLabel\([^}]+unreadNotificationCount\)\}/);
    assert.match(source, /<NotificationCount count=\{unreadNotificationCount\} \/>/);
  }
  assert.match(catalog, /accessibilityLabel=\{notificationCountLabel\(label, badgeCount\)\}/);
  assert.match(catalog, /<NotificationCount count=\{badgeCount\}/);
  assert.match(catalog, /hasNotificationCount \? \{ width: 64, height: 48 \}/);
  assert.doesNotMatch(runway, /headerBadge:/);
  assert.doesNotMatch(me, /notificationBadge:/);
  assert.doesNotMatch(catalog, /headerIconBadge:/);
});
