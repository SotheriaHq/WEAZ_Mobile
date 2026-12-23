import type { MobileNotification } from '@/src/api/NotificationsApi';

export type NotificationGroup = {
  title: string;
  items: MobileNotification[];
};

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function formatNotificationAge(dateValue: string, now = new Date()) {
  const target = new Date(dateValue).getTime();
  const current = now.getTime();
  if (!Number.isFinite(target) || !Number.isFinite(current)) return '—';
  const delta = Math.max(0, current - target);
  if (delta < MINUTE_MS) return 'now';
  if (delta < HOUR_MS) return `${Math.floor(delta / MINUTE_MS)}m`;
  if (delta < DAY_MS) return `${Math.floor(delta / HOUR_MS)}h`;
  if (delta < 7 * DAY_MS) return `${Math.floor(delta / DAY_MS)}d`;
  return `${Math.floor(delta / (7 * DAY_MS))}w`;
}

function localDayTimestamp(value: Date) {
  return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
}

export function getNotificationGroupLabel(dateValue: string, now = new Date()) {
  const target = new Date(dateValue);
  const targetTimestamp = target.getTime();
  if (!Number.isFinite(targetTimestamp) || !Number.isFinite(now.getTime())) return 'Earlier';

  const dayDifference = Math.max(0, Math.floor((localDayTimestamp(now) - localDayTimestamp(target)) / DAY_MS));

  if (dayDifference === 0) return 'Today';
  if (dayDifference === 1) return 'Yesterday';
  if (dayDifference <= 6) return `${dayDifference} days ago`;
  if (dayDifference <= 13) return '1 week ago';
  return 'Earlier';
}

export function groupNotifications(items: MobileNotification[], now = new Date()): NotificationGroup[] {
  const ordered = [...items].sort((a, b) => {
    const aTime = Date.parse(a.createdAt) || 0;
    const bTime = Date.parse(b.createdAt) || 0;
    return bTime - aTime;
  });
  const buckets = new Map<string, MobileNotification[]>();

  ordered.forEach((item) => {
    const label = getNotificationGroupLabel(item.createdAt, now);
    const current = buckets.get(label) ?? [];
    current.push(item);
    buckets.set(label, current);
  });

  const groupOrder = ['Today', 'Yesterday', '2 days ago', '3 days ago', '4 days ago', '5 days ago', '6 days ago', '1 week ago', 'Earlier'] as const;

  return groupOrder
    .filter((title) => buckets.has(title))
    .map((title) => ({ title, items: buckets.get(title) ?? [] }));
}