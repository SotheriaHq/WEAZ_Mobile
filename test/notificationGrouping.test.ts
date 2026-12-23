import assert from 'node:assert/strict';

import type { MobileNotification } from '../src/api/NotificationsApi';
import { formatNotificationAge, getNotificationGroupLabel, groupNotifications } from '../src/utils/notificationGrouping.js';

function localIso(year: number, monthIndex: number, day: number, hour = 12) {
  return new Date(year, monthIndex, day, hour, 0, 0, 0).toISOString();
}

const now = new Date(2026, 4, 1, 12, 0, 0, 0);

function makeNotification(id: string, createdAt: string): MobileNotification {
  return {
    id,
    type: 'COMMENT_CREATED',
    message: 'Test notification',
    createdAt,
    isRead: false,
  };
}

assert.equal(getNotificationGroupLabel(localIso(2026, 4, 1, 3), now), 'Today');
assert.equal(getNotificationGroupLabel(localIso(2026, 3, 30, 23), now), 'Yesterday');
assert.equal(getNotificationGroupLabel(localIso(2026, 3, 29), now), '2 days ago');
assert.equal(getNotificationGroupLabel(localIso(2026, 3, 27), now), '4 days ago');
assert.equal(getNotificationGroupLabel(localIso(2026, 3, 24), now), '1 week ago');
assert.equal(getNotificationGroupLabel(localIso(2026, 3, 18), now), '1 week ago');
assert.equal(getNotificationGroupLabel(localIso(2026, 3, 17), now), 'Earlier');
assert.equal(getNotificationGroupLabel('not-a-date', now), 'Earlier');

const grouped = groupNotifications(
  [
    makeNotification('n4', localIso(2026, 3, 17)),
    makeNotification('n1', localIso(2026, 4, 1, 3)),
    makeNotification('n3', localIso(2026, 3, 27)),
    makeNotification('n2', localIso(2026, 3, 30, 23)),
  ],
  now,
);

assert.deepEqual(grouped.map((group) => group.title), ['Today', 'Yesterday', '4 days ago', 'Earlier']);
assert.deepEqual(grouped[0]?.items.map((item) => item.id), ['n1']);
assert.deepEqual(grouped[1]?.items.map((item) => item.id), ['n2']);
assert.deepEqual(grouped[2]?.items.map((item) => item.id), ['n3']);
assert.deepEqual(grouped[3]?.items.map((item) => item.id), ['n4']);

console.log('notification grouping tests passed');
const hour = 60 * 60 * 1000;
const day = 24 * hour;
const minute = 60 * 1000;
const ago = (milliseconds: number) => new Date(now.getTime() - milliseconds).toISOString();
for (const [delta, label] of [
  [-minute, 'now'], [0, 'now'], [minute - 1, 'now'],
  [minute, '1m'], [59 * minute, '59m'], [hour - 1, '59m'],
  [hour, '1h'], [2 * hour, '2h'], [5 * hour, '5h'], [23 * hour, '23h'],
  [day - 1, '23h'], [day, '1d'], [2 * day, '2d'], [3 * day, '3d'],
  [5 * day, '5d'], [6 * day, '6d'], [7 * day - 1, '6d'], [7 * day, '1w'],
  [14 * day - 1, '1w'], [14 * day, '2w'],
] as const) assert.equal(formatNotificationAge(ago(delta), now), label);
assert.equal(formatNotificationAge('not-a-date', now), '—');
assert.equal(formatNotificationAge(ago(day), new Date(NaN)), '—');
const expectedGroups = ['Today','Yesterday','2 days ago','3 days ago','4 days ago','5 days ago','6 days ago','1 week ago'];
const days = Array.from({ length:8 },(_,i)=>makeNotification('day-'+i,localIso(2026,4,1-i,23)));
assert.deepEqual(groupNotifications(days.reverse(),now).map(g=>g.title),expectedGroups);
for (let i=0;i<expectedGroups.length;i++) assert.equal(getNotificationGroupLabel(localIso(2026,4,1-i,23),now),expectedGroups[i]);
assert.equal(getNotificationGroupLabel(localIso(2026,3,30,23),new Date(2026,4,1,0,1)), 'Yesterday');
assert.equal(getNotificationGroupLabel(localIso(2026,4,2,12),now),'Today');
console.log('notification elapsed minute/hour/day/week and chronological day groups passed');

assert.equal(getNotificationGroupLabel(localIso(2026,2,7,12),new Date(2026,2,9,12)), '2 days ago');
assert.equal(getNotificationGroupLabel(localIso(2026,2,8,23),new Date(2026,2,9,0,1)), 'Yesterday');
assert.equal(getNotificationGroupLabel(localIso(2026,10,1,12),new Date(2026,10,3,12)), '2 days ago');
