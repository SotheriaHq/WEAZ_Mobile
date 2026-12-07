import { Header } from '@/components/ui/Header';
import { useCommitCost } from '@/src/perf/commitCost';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View, type ListRenderItem } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';

import { AppBackButton } from '@/components/ui/AppBackButton';
import { AppText } from '@/components/ui/AppText';
import {
  describeNotificationCategory,
  describeNotificationSegments,
  describeNotificationText,
  type NotificationCopySource,
} from '@/src/features/notifications/notificationCopy';
import { Button } from '@/components/ui/Button';
import { StableImage } from '@/components/ui/StableImage';
import { NotificationsApi, type MobileNotification } from '@/src/api/NotificationsApi';
import { useAuth } from '@/src/auth/AuthContext';
import { useCachedQuery } from '@/src/cache/cachedQuery';
import { notificationsListQuery } from '@/src/features/notifications/notificationsQuery';
import { useResolvedImageUri } from '@/src/hooks/useResolvedImageUri';
import { groupNotifications } from '@/src/utils/notificationGrouping';
import {
  decrementUnreadNotificationCount,
  incrementUnreadNotificationCount,
  replaceUnreadNotificationCount,
  useNotificationRealtimeChannel,
} from '@/src/realtime/notifications';
import { LAYOUT, tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { routeForNotification } from '@/src/utils/mobileRouting';
import { navPerf } from '@/src/utils/navPerf';
import { MuseLoader } from '@/components/ui/MuseLoader';

type NotificationGroup = {
  title: string;
  items: MobileNotification[];
};

function getErrorMessage(error: unknown) {
  const message =
    (error as { response?: { data?: { message?: string | string[] } }; message?: string })?.response?.data?.message;
  if (Array.isArray(message)) return message.filter(Boolean).join(', ');
  if (typeof message === 'string' && message.trim()) return message;
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'Unable to load notifications right now.';
}

function actorName(item: MobileNotification) {
  const fullName = [item.actor?.firstName, item.actor?.lastName].filter(Boolean).join(' ').trim();
  return item.actor?.username || fullName || (item.type.toUpperCase().includes('SYSTEM') ? 'ARU' : 'Someone');
}

function compactTime(value: string) {
  const timestamp = new Date(value).getTime();
  const delta = Math.max(0, Date.now() - (Number.isNaN(timestamp) ? Date.now() : timestamp));
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (delta < minute) return 'now';
  if (delta < hour) return `${Math.floor(delta / minute)}m`;
  if (delta < day) return `${Math.floor(delta / hour)}h`;
  return `${Math.floor(delta / day)}d`;
}

function notificationCopySource(item: MobileNotification): NotificationCopySource {
  const payload = item.payload as Record<string, unknown> | undefined;
  const readString = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : null;

  return {
    type: item.type,
    message: item.message ?? null,
    actorName: actorName(item),
    contentTitle:
      readString(payload?.contentTitle) ??
      readString(payload?.title) ??
      readString(payload?.designTitle) ??
      readString(payload?.collectionTitle) ??
      null,
    excerpt: readString(payload?.excerpt),
  };
}

function NotificationCopy({ item }: { item: MobileNotification }) {
  const source = notificationCopySource(item);
  const segments = describeNotificationSegments(source);

  return (
    <AppText variant="notification" italic accessibilityLabel={describeNotificationText(source)}>
      {segments.map((segment, index) => {
        const key = `${segment.kind}-${index}`;
        if (segment.kind === 'actor') {
          return (
            <AppText key={key} variant="notificationStrong" italic>
              {segment.text}
            </AppText>
          );
        }
        if (segment.kind === 'content') {
          return (
            <AppText key={key} variant="notification" tone="primary" italic>
              {segment.text}
            </AppText>
          );
        }
        if (segment.kind === 'quote') {
          return (
            <AppText key={key} variant="notification" tone="secondary" italic>
              {segment.text}
            </AppText>
          );
        }
        return (
          <AppText key={key} variant="notification" tone="secondary" italic>
            {segment.text}
          </AppText>
        );
      })}
    </AppText>
  );
}

function NotificationAvatar({ item }: { item: MobileNotification }) {
  const { theme } = useTheme();
  const avatarUri = useResolvedImageUri({ src: item.actor?.profileImage ?? undefined });
  const system = !item.actor?.id || item.type.toUpperCase().includes('SYSTEM');

  if (system) {
    return (
      <View style={[styles.avatar, { backgroundColor: theme.colors.primarySoft }]}>
        <AppText variant="captionBold" tone="primary">🔔</AppText>
      </View>
    );
  }

  if (avatarUri) {
    return <StableImage uri={avatarUri} containerStyle={styles.avatar} imageStyle={styles.avatar} />;
  }

  return (
    <View style={[styles.avatar, { backgroundColor: theme.colors.primarySoft }]}>
      <AppText variant="captionBold" tone="primary">
        {actorName(item).slice(0, 1).toUpperCase()}
      </AppText>
    </View>
  );
}

function bagEntityLinks(item: MobileNotification): {
  content: { label: string; href: Href } | null;
  brand: { label: string; href: Href } | null;
} {
  if (!item.type.toUpperCase().startsWith('BAG_')) {
    return { content: null, brand: null };
  }

  const payload = (item.payload ?? {}) as Record<string, unknown>;
  const readString = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : null;
  const firstOf = (value: unknown) => (Array.isArray(value) ? readString(value[0]) : null);

  const sourceType = readString(payload.sourceType)?.toUpperCase() ?? null;
  const productId =
    readString(payload.productId) ??
    firstOf(payload.productIds) ??
    (sourceType === 'PRODUCT' ? readString(payload.sourceId) : null);
  const title =
    readString(payload.productName) ??
    readString(payload.collectionName) ??
    firstOf(payload.productNames) ??
    readString(payload.topItemTitle);
  const brandId = readString(payload.brandId);
  const brandName = readString(payload.brandName);

  return {
    content:
      productId && title
        ? {
            label: title,
            href: { pathname: '/products/[productId]', params: { productId } } as Href,
          }
        : null,
    brand:
      brandId && brandName
        ? {
            label: brandName,
            href: { pathname: '/catalog/[brandId]', params: { brandId } } as Href,
          }
        : null,
  };
}

const NotificationRow = React.memo(function NotificationRow({
  item,
  onOpen,
}: {
  item: MobileNotification;
  onOpen: (item: MobileNotification) => void;
}) {
  const { theme } = useTheme();
  const unread = !item.isRead;
  const onPress = useCallback(() => onOpen(item), [item, onOpen]);
  const entityLinks = bagEntityLinks(item);
  const rawPreview = item.target?.preview ?? (typeof item.payload?.preview === 'string' ? item.payload.preview : null);
  const previewUri =
    rawPreview && !rawPreview.startsWith('/') ? rawPreview : null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: unread ? theme.colors.surface : 'transparent',
          borderLeftWidth: unread ? 2 : 0,
          borderLeftColor: theme.colors.primary,
        },
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={styles.rowTop}>
        <NotificationAvatar item={item} />
        <View style={styles.copyWrap}>
          <View style={styles.rowMeta}>
            <AppText variant="captionBold" tone={unread ? 'primary' : 'muted'}>
              {describeNotificationCategory(item.type)}
            </AppText>
            <AppText variant="captionRegular" tone="muted">
              {compactTime(item.createdAt)}
            </AppText>
          </View>
          <NotificationCopy item={item} />
          {entityLinks.content || entityLinks.brand ? (
            <View style={styles.entityRow}>
              {entityLinks.content ? (
                <Pressable
                  onPress={() => drillDownPush(entityLinks.content!.href)}
                  hitSlop={8}
                  accessibilityRole="link"
                  accessibilityLabel={`Open ${entityLinks.content.label}`}
                >
                  <AppText variant="smallBold" tone="primary">
                    {entityLinks.content.label}
                  </AppText>
                </Pressable>
              ) : null}
              {entityLinks.content && entityLinks.brand ? (
                <AppText variant="small" tone="muted">
                  ·
                </AppText>
              ) : null}
              {entityLinks.brand ? (
                <Pressable
                  onPress={() => drillDownPush(entityLinks.brand!.href)}
                  hitSlop={8}
                  accessibilityRole="link"
                  accessibilityLabel={`Open ${entityLinks.brand.label}'s catalogue`}
                >
                  <AppText variant="smallBold" tone="primary">
                    {entityLinks.brand.label}
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
        {previewUri ? (
          <StableImage uri={previewUri} containerStyle={styles.previewThumb} imageStyle={styles.previewThumb} />
        ) : null}
        {unread ? <View style={[styles.unreadDot, { backgroundColor: theme.colors.primary }]} /> : null}
      </View>
    </Pressable>
  );
});

type NotificationListEntry =
  | { kind: 'header'; key: string; title: string; first: boolean }
  | { kind: 'row'; key: string; item: MobileNotification };

function flattenNotificationGroups(groups: NotificationGroup[]): NotificationListEntry[] {
  const entries: NotificationListEntry[] = [];
  groups.forEach((group, groupIndex) => {
    entries.push({ kind: 'header', key: `h:${group.title}`, title: group.title, first: groupIndex === 0 });
    group.items.forEach((item) => {
      entries.push({ kind: 'row', key: item.id, item });
    });
  });
  return entries;
}

const NotificationGroupHeader = React.memo(function NotificationGroupHeader({
  title,
  first,
}: {
  title: string;
  first: boolean;
}) {
  const { theme } = useTheme();
  return (
    <View style={[styles.groupHeader, first ? null : styles.groupHeaderSpaced]}>
      <AppText variant="bodyBold">{title}</AppText>
      <View style={[styles.groupDivider, { backgroundColor: theme.colors.border }]} />
    </View>
  );
});

const notificationEntryKey = (entry: NotificationListEntry) => entry.key;

export default function NotificationsScreen() {
  useCommitCost('Notifications');
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { status, token, user } = useAuth();
  const hasAuthenticatedSession = status === 'authenticated' && Boolean(token) && Boolean(user?.id);
  const [markingAll, setMarkingAll] = useState(false);

  const notificationsQuery = useCachedQuery<MobileNotification[]>({
    ...notificationsListQuery(user?.id),
    enabled: hasAuthenticatedSession,
  });
  const items = useMemo(() => notificationsQuery.data ?? [], [notificationsQuery.data]);
  const mutateItems = notificationsQuery.mutate;
  const loading = hasAuthenticatedSession && notificationsQuery.isLoading;
  const error = notificationsQuery.error ? getErrorMessage(notificationsQuery.error) : null;
  const refetchNotifications = notificationsQuery.refetch;

  const groups = useMemo(() => groupNotifications(items), [items]);
  const entries = useMemo(() => flattenNotificationGroups(groups), [groups]);
  const unreadCount = useMemo(
    () => items.reduce((total, item) => (item.isRead ? total : total + 1), 0),
    [items],
  );

  const load = useCallback(async () => {
    if (!hasAuthenticatedSession) return;
    await refetchNotifications({ forceRefresh: true }).catch(() => undefined);
  }, [hasAuthenticatedSession, refetchNotifications]);

  const handleOpenNotification = useCallback((item: MobileNotification) => {
    if (!item.isRead) {
      decrementUnreadNotificationCount(1);
      mutateItems((current) => (current ?? []).map((entry) => (entry.id === item.id ? { ...entry, isRead: true } : entry)));
      void NotificationsApi.markAsRead(item.id).catch(() => {
        incrementUnreadNotificationCount(1);
        mutateItems((current) => (current ?? []).map((entry) => (entry.id === item.id ? { ...entry, isRead: false } : entry)));
      });
    }
    navPerf.tap('notifications→target');
    navPerf.navigationCalled();
    drillDownPush(routeForNotification(item, user));
  }, [user]);

  const renderEntry = useCallback<ListRenderItem<NotificationListEntry>>(
    ({ item: entry }) =>
      entry.kind === 'header' ? (
        <NotificationGroupHeader title={entry.title} first={entry.first} />
      ) : (
        <NotificationRow item={entry.item} onOpen={handleOpenNotification} />
      ),
    [handleOpenNotification],
  );

  const handleMarkAllRead = useCallback(async () => {
    setMarkingAll(true);
    try {
      await NotificationsApi.markAllAsRead();
      mutateItems((current) => (current ?? []).map((item) => ({ ...item, isRead: true })));
      replaceUnreadNotificationCount(0);
    } finally {
      setMarkingAll(false);
    }
  }, [mutateItems]);

  const handleRealtimeCreated = useCallback((notification: MobileNotification) => {
    mutateItems((current) => [notification, ...(current ?? []).filter((entry) => entry.id !== notification.id)]);
  }, [mutateItems]);

  const handleRealtimeDeleted = useCallback(({ id }: { id?: string }) => {
    if (!id) return;
    mutateItems((current) => (current ?? []).filter((entry) => entry.id !== id));
  }, [mutateItems]);

  useNotificationRealtimeChannel({
    enabled: hasAuthenticatedSession,
    token,
    userId: user?.id ?? null,
    onCreated: handleRealtimeCreated,
    onDeleted: handleRealtimeDeleted,
    onResync: load,
  });

  if (!hasAuthenticatedSession) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <Header wrapText title="Notifications" left={<AppBackButton fallbackHref="/(tabs)" />} />
        <View style={styles.stateWrap}>
          {status === 'loading' ? (
            <MuseLoader size={20} />
          ) : (
            <>
              <AppText variant="subtitle">Notifications</AppText>
              <AppText variant="body" tone="muted" style={styles.guestStateText}>
                Sign in to see activity on your designs, orders, and messages.
              </AppText>
              <Button
                title="Sign in"
                onPress={() =>
                  drillDownPush({ pathname: '/(auth)/login', params: { next: '/notifications' } } as any)
                }
              />
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      {/* Count and "Mark all as read" sit together in the header (owner, Nov
          2026): the count is an inline number on the action, not a raised
          badge floating on its own. */}
      <Header wrapText title="Notifications" left={<AppBackButton fallbackHref="/(tabs)" />}
        right={unreadCount > 0 ? (
          <Pressable
            onPress={() => void handleMarkAllRead()}
            disabled={markingAll}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Mark all ${unreadCount} notifications as read`}
            accessibilityState={{ busy: markingAll, disabled: markingAll }}
            style={({ pressed }) => [styles.markAll, pressed ? styles.pressed : null]}
          >
            {markingAll ? (
              <MuseLoader size={14} />
            ) : (
              <AppText variant="caption" tone="secondary">
                Mark all as read ·{' '}
                <AppText variant="captionBold" tone="primary">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </AppText>
              </AppText>
            )}
          </Pressable>
        ) : undefined} />

      {loading ? (
        <View style={styles.stateWrap}>
          <MuseLoader size={20} />
          <AppText variant="body" tone="muted">Loading notifications...</AppText>
        </View>
      ) : error ? (
        <View style={styles.stateWrap}>
          <AppText variant="subtitle">⚠️</AppText>
          <AppText variant="bodyBold">Could not load notifications</AppText>
          <AppText variant="body" tone="muted">{error}</AppText>
          <Button title="Retry" onPress={() => void load()} size="sm" />
        </View>
      ) : groups.length === 0 ? (
        <View style={styles.stateWrap}>
          <AppText variant="subtitle">🔔</AppText>
          <AppText variant="bodyBold">You're all caught up</AppText>
          <AppText variant="body" tone="muted">New activity will appear here.</AppText>
        </View>
      ) : (
        <FlatList
          data={entries}
          keyExtractor={notificationEntryKey}
          renderItem={renderEntry}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={6}
          updateCellsBatchingPeriod={50}
          windowSize={7}
          removeClippedSubviews
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + LAYOUT.TAB_BAR_HEIGHT + tokens.spacing.lg },
          ]}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    gap: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.lg,
    paddingBottom: tokens.spacing.md,
    borderBottomWidth: 0,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  headerCopy: {
    flex: 1,
    gap: tokens.spacing.xs,
    minWidth: 0,
  },
  content: {
    paddingTop: tokens.spacing.md + tokens.spacing.sm,
  },
  stateWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.xl,
  },
  guestStateText: {
    textAlign: 'center',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.md,
    paddingBottom: tokens.spacing.sm,
  },
  groupHeaderSpaced: {
    paddingTop: tokens.spacing.lg + tokens.spacing.sm * 2,
  },
  groupDivider: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  row: {
    minHeight: 86,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.md,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  copyWrap: {
    flex: 1,
    gap: tokens.spacing.xs,
  },
  previewThumb: {
    width: 48,
    height: 64,
    borderRadius: tokens.radius.md,
  },
  rowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  entityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 4,
  },
  markAll: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.sm,
  },
  pressed: {
    opacity: 0.82,
  },
});
