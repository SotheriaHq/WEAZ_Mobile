import { NotificationsApi, type MobileNotification } from '@/src/api/NotificationsApi';
import { preloadQuery } from '@/src/cache/cachedQuery';
import { cachePolicies } from '@/src/cache/policies';
import { queryKeys } from '@/src/query/queryKeys';
import { replaceUnreadNotificationCount } from '@/src/realtime/notifications';

const NOTIFICATIONS_PAGE_SIZE = 100;

export function notificationsListQuery(userId: string | null | undefined) {
  return {
    key: queryKeys.notifications.list(userId),
    fetcher: async (): Promise<MobileNotification[]> => {
      const [response, unread] = await Promise.all([
        NotificationsApi.list(undefined, NOTIFICATIONS_PAGE_SIZE),
        NotificationsApi.getUnreadCount(),
      ]);
      replaceUnreadNotificationCount(unread.count);
      return response.items;
    },
    policy: cachePolicies.defaultQuery,
  };
}

export function warmNotificationsList(userId: string | null | undefined): void {
  if (!userId) return;
  void preloadQuery(notificationsListQuery(userId)).catch(() => undefined);
}
