import type { MobileNotification } from '@/src/api/NotificationsApi';

type OwnedPushResult = { kind: 'owned'; notification: MobileNotification } | { kind: 'unavailable' | 'discarded' };

export async function resolveOwnedPushNotification(
  id: string, current: () => boolean, lookup: (id: string) => Promise<MobileNotification>,
): Promise<OwnedPushResult> {
  if (!current()) return { kind: 'discarded' };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))
    return { kind: 'unavailable' };
  try {
    const notification = await lookup(id);
    if (!current()) return { kind: 'discarded' };
    return notification?.id === id && typeof notification.type === 'string'
      ? { kind: 'owned', notification } : { kind: 'unavailable' };
  } catch {
    return { kind: current() ? 'unavailable' : 'discarded' };
  }
}
