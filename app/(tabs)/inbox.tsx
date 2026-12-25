import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import {
  STUDIO_SURFACE_PARAM,
  STUDIO_SURFACE_PARAM_VALUE,
} from '@/src/navigation/nativeIslandConfig';
import { useFocusEffect } from 'expo-router';
import { router, useLocalSearchParams } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { CollapsibleSearch } from '@/components/ui/CollapsibleSearch';
import { ScreenState } from '@/components/ui/ScreenState';
import { Skeleton } from '@/components/ui/Skeleton';
import { StableImage } from '@/components/ui/StableImage';
import { Tabs } from '@/components/catalog/Tabs';
import { isInboxRequestCurrent } from '@/src/features/messaging/inboxRequestScope';
import { getApiSecurityIdentity, getApiSessionScope } from '@/src/api/httpClient';
import { MessagingApi } from '@/src/api/MessagingApi';
import { useAuth } from '@/src/auth/AuthContext';
import { useResolvedImageUri } from '@/src/hooks/useResolvedImageUri';
import {
  refreshUnreadMessageCount,
  useMessagingRealtimeChannel,
} from '@/src/realtime/messaging';
import { readWarmScreenState, writeWarmScreenState } from '@/src/state/screenWarmState';
import { useDeferredScreenWork } from '@/src/hooks/useDeferredScreenWork';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { navPerf } from '@/src/utils/navPerf';
import { useCommitCost } from '@/src/perf/commitCost';
import { useScreenArrival } from '@/src/perf/usePerfStages';
import type {
  ConversationListResponse,
  ConversationSummary,
  MessageDeliveredRealtimeEvent,
  MessageReadRealtimeEvent,
} from '@/src/types/messaging';
import { MessageReceiptTicks } from '@/components/messaging/MessageReceiptTicks';
import {
  applyConversationDelivered,
  applyConversationRead,
  conversationReceiptState,
} from '@/src/features/messaging/conversationReceipts';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { MuseLoader } from '@/components/ui/MuseLoader';

type FilterKey = 'all' | 'unread' | 'orders';
type InboxCursor = ConversationListResponse['endCursor'];
type LoadMode = 'reset' | 'refresh' | 'more' | 'realtime';

type InboxWarmSnapshot = {
  conversations: ConversationSummary[];
  cursor: InboxCursor;
  hasNextPage: boolean;
};

const PAGE_SIZE = 50;
const REALTIME_REFRESH_DEBOUNCE_MS = 400;
const FILTER_TABS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'orders', label: 'Orders' },
];

function getErrorMessage(error: unknown) {
  const message =
    (error as { response?: { data?: { message?: string | string[] } }; message?: string })?.response?.data?.message;
  if (Array.isArray(message)) return message.filter(Boolean).join(', ');
  if (typeof message === 'string' && message.trim()) return message;
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'Unable to load messages right now.';
}

function mergeConversationPages(current: ConversationSummary[], incoming: ConversationSummary[]) {
  const byId = new Map<string, ConversationSummary>();
  [...current, ...incoming].forEach((item) => {
    byId.set(item.threadId, item);
  });
  return Array.from(byId.values()).sort((a, b) => {
    const aTime = Date.parse(a.lastMessageAt ?? a.createdAt ?? '');
    const bTime = Date.parse(b.lastMessageAt ?? b.createdAt ?? '');
    return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
  });
}

function formatConversationTime(value: string | null) {
  if (!value) return 'No date';
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'No date';

  const delta = Math.max(0, Date.now() - timestamp);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (delta < minute) return 'now';
  if (delta < hour) return `${Math.floor(delta / minute)}m`;
  if (delta < day) return `${Math.floor(delta / hour)}h`;
  if (delta < 7 * day) return `${Math.floor(delta / day)}d`;

  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function getConversationName(item: ConversationSummary) {
  return item.participant?.name ?? item.participant?.username ?? item.title ?? 'Conversation';
}

function getConversationInitials(item: ConversationSummary) {
  const source =
    item.participant?.name ??
    item.participant?.username ??
    item.title ??
    '';
  const initials = source
    .replace(/^(conversation with|inquiry with)\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return initials || '💬';
}

/**
 * `[Attachment]` is a PLACEHOLDER the API stores when a message has no text
 * (`messaging.service.ts`), not a line anybody wrote. It was being printed
 * verbatim, square brackets and all — the list read like a log file where a
 * photo had arrived.
 *
 * The value is persisted per conversation, so old rows carry it whatever the
 * API stores next; translating it here covers those too.
 */
const ATTACHMENT_PLACEHOLDER = /^\[attachments?\]$/i;

function getConversationPreview(item: ConversationSummary) {
  const subtitle = item.subtitle?.trim();
  if (!subtitle) return 'No messages yet';
  if (ATTACHMENT_PLACEHOLDER.test(subtitle)) return '📎 Photo';
  return subtitle;
}

/**
 * Only labels that tell the reader something they could not otherwise know.
 *
 * An order number does: it says which of several conversations with the same
 * brand this one is about. "Inquiry" did not — every thread that is not about
 * an order is an inquiry, so the label was on most rows, said the same thing
 * on all of them, and was a piece of internal vocabulary at that. The context
 * type still exists and the backend still routes on it; it is just not news.
 */
function getContextLabel(item: ConversationSummary) {
  if (item.customOrderId) {
    return `Custom #${item.customOrderId.slice(0, 8).toUpperCase()}`;
  }
  if (item.orderId) {
    return `Order #${item.orderId.slice(0, 8).toUpperCase()}`;
  }
  return null;
}

function isMuted(item: ConversationSummary) {
  if (!item.mutedUntil) return false;
  const timestamp = Date.parse(item.mutedUntil);
  return Number.isFinite(timestamp) ? timestamp > Date.now() : true;
}

function matchesFilter(item: ConversationSummary, filter: FilterKey) {
  if (filter === 'unread') {
    return item.hasUnread || item.unreadCount > 0;
  }
  if (filter === 'orders') {
    return Boolean(item.orderId || item.customOrderId || item.contextType === 'STANDARD_ORDER' || item.contextType === 'CUSTOM_ORDER');
  }
  return true;
}

function matchesSearch(item: ConversationSummary, query: string) {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;

  const participant = item.participant;
  const values = [
    item.title,
    item.subtitle,
    participant?.name,
    participant?.username,
    participant?.firstName,
    participant?.lastName,
    item.orderId,
    item.customOrderId,
    item.inquiryId,
  ];

  return values.some((value) => typeof value === 'string' && value.toLowerCase().includes(trimmed));
}

function buildThreadParams(item: ConversationSummary) {
  return {
    threadId: item.threadId,
    conversationId: item.conversationId,
    ...(item.orderId ? { orderId: item.orderId } : null),
    ...(item.customOrderId ? { customOrderId: item.customOrderId } : null),
    ...(item.context.messageId ? { messageId: item.context.messageId } : null),
    // Pass the known participant identity through to the chat screen so the
    // header shows the real name/avatar immediately — before (and even when)
    // message contents are unavailable (empty or own-only threads).
    ...(item.participant?.name ? { participantName: item.participant.name } : null),
    ...(item.participant?.username ? { participantUsername: item.participant.username } : null),
    ...(item.participant?.avatarUrl ? { participantAvatarUrl: item.participant.avatarUrl } : null),
    ...(item.participant?.id ? { participantId: item.participant.id } : null),
  };
}

function ConversationAvatar({ item }: { item: ConversationSummary }) {
  const { theme } = useTheme();
  const avatarUri = useResolvedImageUri({
    src: item.participant?.avatarUrl,
    debugContext: { sourceField: 'messaging.participant.avatarUrl' },
  });

  const fallback = (
    <View style={[styles.avatarFallback, { backgroundColor: theme.colors.primarySoft }]}>
      <AppText variant="captionBold" tone="primary">{getConversationInitials(item)}</AppText>
    </View>
  );

  if (!avatarUri) {
    return fallback;
  }

  return (
    <StableImage
      uri={avatarUri}
      containerStyle={styles.avatar}
      imageStyle={styles.avatar}
      fallback={fallback}
    />
  );
}

const ConversationRow = memo(function ConversationRow({
  item,
  onPress,
}: {
  item: ConversationSummary;
  onPress: (item: ConversationSummary) => void;
}) {
  const { theme } = useTheme();
  const name = getConversationName(item);
  const contextLabel = getContextLabel(item);
  const muted = isMuted(item);
  const unread = item.unreadCount > 0 || item.hasUnread;
  const receipt = conversationReceiptState(item);

  const handlePress = useCallback(() => {
    onPress(item);
  }, [item, onPress]);

  return (
    /*
      Unread has to LOOK unread.

      Read and unread rows used to share a surface and differ only by the TONE
      of the timestamp and the preview — so finding what still needed answering
      meant reading the whole list. Messenger, Instagram DMs and WhatsApp all
      separate the two with a filled surface plus a solid marker, and they carry
      the signal on three channels at once (surface, weight, dot) so it survives
      colour-blindness and a dimmed screen outdoors.

      `primarySoft` rather than a hand-mixed alpha, so the wash tracks the theme
      in both schemes.
    */
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.rowPressable,
        unread ? { backgroundColor: theme.colors.primarySoft } : null,
        pressed ? { backgroundColor: theme.colors.surfaceAlt } : null,
      ]}
      accessibilityRole="button"
      accessibilityLabel={
        unread
          ? `Open unread conversation with ${name}`
          : `Open conversation with ${name}`
      }
    >
      {unread ? (
        <View
          style={[styles.unreadEdge, { backgroundColor: theme.colors.primary }]}
          pointerEvents="none"
        />
      ) : null}
      <View style={styles.row}>
        <ConversationAvatar item={item} />
        <View style={[styles.rowBody, { borderBottomColor: theme.colors.border }]}>
          <View style={styles.rowTop}>
            <View style={styles.nameWrap}>
              <AppText variant="bodyBold" numberOfLines={1} style={styles.flexText}>
                {name}
              </AppText>
              {muted ? (
                <View style={[styles.metaPill, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <AppText variant="captionRegular" tone="muted">Muted</AppText>
                </View>
              ) : null}
            </View>
            <AppText variant="captionRegular" tone={unread ? 'primary' : 'muted'} numberOfLines={1}>
              {formatConversationTime(item.lastMessageAt ?? item.createdAt)}
            </AppText>
          </View>

          <View style={styles.rowBottom}>
            <View style={styles.previewWrap}>
              {/*
                An unread preview is the line that says whether this needs
                answering now, so it gets the emphatic variant rather than a
                slightly less grey tone.
              */}
              <View style={styles.previewLine}>
                {receipt ? (
                  <MessageReceiptTicks
                    state={receipt}
                    size={14}
                    color={theme.colors.textMuted}
                    readColor={theme.colors.success}
                  />
                ) : null}
                <AppText
                  variant={unread ? 'captionBold' : 'small'}
                  tone={unread ? 'default' : 'muted'}
                  numberOfLines={1}
                  style={styles.flexText}
                >
                  {getConversationPreview(item)}
                </AppText>
              </View>
              {contextLabel ? (
                <AppText variant="captionRegular" tone="muted" numberOfLines={1}>
                  {contextLabel}
                </AppText>
              ) : null}
            </View>

            {item.unreadCount > 0 ? (
              <View style={[styles.unreadBadge, { backgroundColor: theme.colors.primary }]}>
                <AppText variant="captionBold" tone="inverse" numberOfLines={1}>
                  {item.unreadCount > 99 ? '99+' : String(item.unreadCount)}
                </AppText>
              </View>
            ) : unread ? (
              /* Unread with no count from the server — the dot is the honest
                 form of "there is something here". */
              <View style={[styles.unreadDot, { backgroundColor: theme.colors.primary }]} />
            ) : null}
          </View>
        </View>
      </View>
    </Pressable>
  );
});

function MessagesSkeleton({ bottomPadding }: { bottomPadding: number }) {
  return (
    <View style={[styles.skeletonWrap, { paddingBottom: bottomPadding }]}>
      {Array.from({ length: 8 }).map((_, index) => (
        <View key={index} style={styles.skeletonRow}>
          <Skeleton width={52} height={52} borderRadius={16} />
          <View style={styles.skeletonCopy}>
            <View style={styles.skeletonTopLine}>
              <Skeleton width="55%" height={16} borderRadius={6} />
              <Skeleton width={36} height={12} borderRadius={5} />
            </View>
            <Skeleton width="78%" height={14} borderRadius={5} />
            <Skeleton width="32%" height={12} borderRadius={5} />
          </View>
        </View>
      ))}
    </View>
  );
}

export default function InboxScreen() {
  const { status, user } = useAuth();
  const scope = getApiSessionScope();
  return <InboxContent key={JSON.stringify([status, user?.id ?? null, scope])} />;
}

function InboxContent() {
  useCommitCost('Inbox');
  // Same missing-probe gap as Catalogue — see the note there. Every
  // `tabs→inbox` flow in the capture reported `mounted=no` for want of this.
  useScreenArrival('tabs→inbox');
  const flowKey = 'inbox';
  // Phase 1 nav perf markers (gated, no behavior change)
  React.useEffect(() => {
    navPerf.screenMounted(flowKey);
  }, []);

  React.useLayoutEffect(() => {
    navPerf.shellVisible(flowKey);
  }, []);

  React.useEffect(() => {
    navPerf.firstVisibleUi(flowKey);
  }, []);

  const { theme } = useTheme();
  /**
   * `surface=studio` means the brand arrived here from the Studio dock's
   * Messages chip, and the island is showing the Studio dock rather than the
   * shopper one. Opening a conversation has to carry that forward or the dock
   * changes under the brand mid-flow — see `isStudioIslandPath`.
   */
  const localParams = useLocalSearchParams<{ surface?: string | string[] }>();
  const surfaceParam = Array.isArray(localParams.surface)
    ? localParams.surface[0]
    : localParams.surface;
  const studioSurfaceParams = useMemo(
    () =>
      surfaceParam === STUDIO_SURFACE_PARAM_VALUE
        ? { [STUDIO_SURFACE_PARAM]: STUDIO_SURFACE_PARAM_VALUE }
        : {},
    [surfaceParam],
  );
  const { standardScreenBottomPadding } = useScreenChrome();
  const { status, token, user } = useAuth();
  const deferredWorkReady = useDeferredScreenWork();
  const inboxWarmStateKey = status === 'authenticated' && user?.id ? `inbox:${user.id}` : null;
  const initialWarmInboxSnapshot = inboxWarmStateKey ? readWarmScreenState<InboxWarmSnapshot>(inboxWarmStateKey) : null;
  const [conversations, setConversations] = useState<ConversationSummary[]>(() => initialWarmInboxSnapshot?.conversations ?? []);
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [loading, setLoading] = useState(() => status === 'authenticated' && !initialWarmInboxSnapshot);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingNavigation, setPendingNavigation] = useState<{
    params: {
      threadId?: string;
      conversationId?: string;
      messageId?: string;
      orderId?: string;
      customOrderId?: string;
    } | null;
  } | null>(null);

  const cursorRef = useRef<InboxCursor>(null);
  const hasNextPageRef = useRef(true);
  const fetchInFlightRef = useRef(false);
  const pendingReloadRef = useRef(false);
  const realtimeRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleRealtimeRefreshRef = useRef<() => void>(() => undefined);
  const skipInitialFocusRefreshRef = useRef(true);
  const conversationsRef = useRef<ConversationSummary[]>(initialWarmInboxSnapshot?.conversations ?? []);
  const requestScope = useRef({ live: true, scope: getApiSessionScope(), identity: getApiSecurityIdentity() });
  React.useLayoutEffect(() => {
    requestScope.current.live = true;
    return () => { requestScope.current.live = false; };
  }, []);
  const [warmInboxSnapshot, setWarmInboxSnapshot] = useState<InboxWarmSnapshot | null>(() => initialWarmInboxSnapshot);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  const filteredConversations = useMemo(
    () => conversations.filter((item) => matchesFilter(item, activeFilter) && matchesSearch(item, searchQuery)),
    [activeFilter, conversations, searchQuery],
  );

  const loadConversations = useCallback(
    async (mode: LoadMode) => {
      const owner = requestScope.current;
      const current = () => isInboxRequestCurrent(owner, getApiSessionScope(), getApiSecurityIdentity());
      if (!current()) return;
      if (status !== 'authenticated' || !inboxWarmStateKey) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
        return;
      }

      const isReset = mode !== 'more';
      const cachedSnapshot = isReset && inboxWarmStateKey ? readWarmScreenState<InboxWarmSnapshot>(inboxWarmStateKey) : null;
      const isBackgroundRefresh = mode === 'reset' && Boolean(cachedSnapshot);
      if (fetchInFlightRef.current) {
        if (isReset) {
          pendingReloadRef.current = true;
        }
        return;
      }
      if (!isReset && !hasNextPageRef.current) return;

      fetchInFlightRef.current = true;
      if (isBackgroundRefresh) {
        navPerf.mark('background_refresh_started', 'tabs→inbox');
      }
      if (mode === 'reset') {
        setLoading(!cachedSnapshot);
        setError(null);
      } else if (mode === 'refresh') {
        setRefreshing(true);
        setError(null);
      } else if (mode === 'more') {
        setLoadingMore(true);
      }

      try {
        const cursor = isReset ? null : cursorRef.current;
        const response = await MessagingApi.listConversations({
          limit: PAGE_SIZE,
          contextType: 'all',
          filter: 'all',
          cursorLastMessageAt: cursor?.cursorLastMessageAt,
          cursorThreadId: cursor?.cursorThreadId,
        }, { _authScope: owner.scope, _securityIdentity: owner.identity ?? undefined });
        if (!current()) return;

        cursorRef.current = response.endCursor;
        hasNextPageRef.current = response.hasNextPage;
        setHasNextPage(response.hasNextPage);
        const nextConversations = isReset ? response.items : mergeConversationPages(conversationsRef.current, response.items);
        setConversations(nextConversations);
        if (inboxWarmStateKey) {
          const nextSnapshot = {
            conversations: nextConversations,
            cursor: response.endCursor,
            hasNextPage: response.hasNextPage,
          };
          setWarmInboxSnapshot(nextSnapshot);
          writeWarmScreenState(inboxWarmStateKey, nextSnapshot);
        }
      } catch (nextError) {
        if (current()) setError(getErrorMessage(nextError));
      } finally {
        if (current()) {
          fetchInFlightRef.current = false;
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
          if (isBackgroundRefresh) {
            navPerf.mark('background_refresh_completed', 'tabs→inbox');
          }

          if (pendingReloadRef.current) {
            pendingReloadRef.current = false;
            void loadConversations('realtime');
          }
        }
      }
    },
    [inboxWarmStateKey, status],
  );

  const scheduleRealtimeRefresh = useCallback(() => {
    if (status !== 'authenticated') return;

    if (realtimeRefreshTimerRef.current) {
      clearTimeout(realtimeRefreshTimerRef.current);
    }

    realtimeRefreshTimerRef.current = setTimeout(() => {
      realtimeRefreshTimerRef.current = null;
      cursorRef.current = null;
      hasNextPageRef.current = true;
      void loadConversations('realtime');
      void refreshUnreadMessageCount({ authenticated: true });
    }, REALTIME_REFRESH_DEBOUNCE_MS);
  }, [loadConversations, status]);

  useEffect(() => {
    scheduleRealtimeRefreshRef.current = scheduleRealtimeRefresh;
  }, [scheduleRealtimeRefresh]);

  useEffect(() => {
    cursorRef.current = null;
    hasNextPageRef.current = true;
    setHasNextPage(false);
    setError(null);
    setSearchQuery('');
    setSearchExpanded(false);
    setActiveFilter('all');

    const cachedSnapshot = inboxWarmStateKey ? readWarmScreenState<InboxWarmSnapshot>(inboxWarmStateKey) : null;
    if (cachedSnapshot) {
      setConversations(cachedSnapshot.conversations);
      setWarmInboxSnapshot(cachedSnapshot);
      cursorRef.current = cachedSnapshot.cursor;
      hasNextPageRef.current = cachedSnapshot.hasNextPage;
      setHasNextPage(cachedSnapshot.hasNextPage);
      setLoading(false);
    } else {
      setConversations([]);
      setWarmInboxSnapshot(null);
      if (status === 'authenticated') {
        setLoading(true);
      }
    }

    if (status === 'authenticated') {
      void loadConversations('reset');
      return;
    }

    setLoading(false);
    void refreshUnreadMessageCount({ authenticated: false });
  }, [loadConversations, status, user?.id]);

  useFocusEffect(
    useCallback(() => {
      if (skipInitialFocusRefreshRef.current) {
        skipInitialFocusRefreshRef.current = false;
        return undefined;
      }
      scheduleRealtimeRefreshRef.current();
      return undefined;
    }, []),
  );

  useEffect(() => {
    if (status !== 'authenticated') return;

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        scheduleRealtimeRefresh();
      }
    });

    return () => subscription.remove();
  }, [scheduleRealtimeRefresh, status]);

  useEffect(() => {
    return () => {
      if (realtimeRefreshTimerRef.current) {
        clearTimeout(realtimeRefreshTimerRef.current);
        realtimeRefreshTimerRef.current = null;
      }
    };
  }, []);

  const handleRealtimeMessageEvent = useCallback(() => {
    scheduleRealtimeRefresh();
  }, [scheduleRealtimeRefresh]);

  const currentUserId = user?.id ?? null;
  const handleRealtimeMessageDelivered = useCallback((payload: MessageDeliveredRealtimeEvent) => {
    setConversations((current) => applyConversationDelivered(current, payload));
  }, []);

  const handleRealtimeMessageRead = useCallback(
    (payload: MessageReadRealtimeEvent) => {
      setConversations((current) => applyConversationRead(current, payload, currentUserId));
      scheduleRealtimeRefresh();
    },
    [currentUserId, scheduleRealtimeRefresh],
  );

  useMessagingRealtimeChannel({
    enabled: deferredWorkReady && status === 'authenticated' && Boolean(user?.id),
    token: token ?? null,
    userId: user?.id ?? null,
    onMessageCreated: handleRealtimeMessageEvent,
    onThreadUpdated: handleRealtimeMessageEvent,
    onMessageRead: handleRealtimeMessageRead,
    onMessageDelivered: handleRealtimeMessageDelivered,
  });

  useEffect(() => {
    navPerf.screenMounted('tabs→inbox');
    navPerf.shellVisible('tabs→inbox');
    navPerf.firstVisibleUi('tabs→inbox');
    if (initialWarmInboxSnapshot) {
      navPerf.mark('cache_hit', 'tabs→inbox');
      navPerf.mark('stale_ui_rendered', 'tabs→inbox');
    } else {
      navPerf.mark('cache_miss', 'tabs→inbox');
      if (status === 'authenticated') navPerf.mark('cold_skeleton_rendered', 'tabs→inbox');
    }
  }, []);

  useEffect(() => {
    if (!deferredWorkReady) return;
    void refreshUnreadMessageCount({ authenticated: status === 'authenticated' });
  }, [deferredWorkReady, status]);

  useEffect(() => {
    if (!loading) {
      navPerf.mark('cached_or_empty_state_visible', 'tabs→inbox');
      navPerf.dataReady('tabs→inbox');
    }
  }, [loading]);

  // Handle pending navigation after authentication
  useEffect(() => {
    if (status === 'authenticated' && pendingNavigation) {
      const { params } = pendingNavigation;
      if (params?.threadId || params?.conversationId) {
        navPerf.tap('inbox→pending_thread');
        navPerf.navigationCalled();
        drillDownPush({
          pathname: '/messages/[threadId]',
          params: {
            threadId: params.threadId || params.conversationId,
            conversationId: params.conversationId || params.threadId,
            ...(params.messageId ? { messageId: params.messageId } : {}),
            ...(params.orderId ? { orderId: params.orderId } : {}),
            ...(params.customOrderId ? { customOrderId: params.customOrderId } : {}),
            ...studioSurfaceParams,
          },
        } as any);
      }
      setPendingNavigation(null);
    }
  }, [status, pendingNavigation]);

  const handleRefresh = useCallback(() => {
    cursorRef.current = null;
    hasNextPageRef.current = true;
    void loadConversations('refresh');
    void refreshUnreadMessageCount({ authenticated: status === 'authenticated' });
  }, [loadConversations, status]);

  const handleEndReached = useCallback(() => {
    if (loading || refreshing || loadingMore || !hasNextPage) return;
    void loadConversations('more');
  }, [hasNextPage, loadConversations, loading, loadingMore, refreshing]);

  const handlePressConversation = useCallback(
    (item: ConversationSummary) => {
      navPerf.tap('inbox→thread');
      navPerf.navigationCalled();
      drillDownPush({
        pathname: '/messages/[threadId]',
        params: { ...buildThreadParams(item), ...studioSurfaceParams },
      } as any);
    },
    [studioSurfaceParams],
  );

  const handleFilterChange = useCallback((key: string) => {
    if (key === 'all' || key === 'unread' || key === 'orders') {
      setActiveFilter(key);
    }
  }, []);

  const renderConversation = useCallback(
    ({ item }: ListRenderItemInfo<ConversationSummary>) => (
      <ConversationRow item={item} onPress={handlePressConversation} />
    ),
    [handlePressConversation],
  );

  const keyExtractor = useCallback((item: ConversationSummary) => item.threadId, []);

  const listFooter = useMemo(
    () => (
      loadingMore ? (
        <View style={styles.footerLoader}>
          <MuseLoader size={20} />
        </View>
      ) : null
    ),
    [loadingMore, theme.colors.primary],
  );

  const isSearching = searchQuery.trim().length > 0;
  const hasLoadedConversations = conversations.length > 0;
  const bottomPadding = standardScreenBottomPadding;
  const stateContainerStyle = useMemo(
    () => [styles.stateWrap, { paddingBottom: bottomPadding }],
    [bottomPadding],
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <View style={styles.headerBlock}>
        <View style={styles.headerRow}>
          <AppText variant="title" numberOfLines={1} style={styles.headerTitle}>
            Messages
          </AppText>
          <CollapsibleSearch
            label="Search messages"
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search names, messages, or order refs"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            expanded={searchExpanded}
            onExpandedChange={setSearchExpanded}
            collapsedVariant="bare"
            containerStyle={[styles.searchControl, searchExpanded ? styles.searchControlExpanded : null]}
          />
        </View>
        <Tabs tabs={FILTER_TABS} activeTab={activeFilter} onTabChange={handleFilterChange} scrollable align="start" />
      </View>

      {status === 'loading' ? (
        <MessagesSkeleton bottomPadding={bottomPadding} />
      ) : status !== 'authenticated' ? (
        <View style={stateContainerStyle}>
          <AppText variant="subtitle">Messages</AppText>
          <AppText variant="body" tone="muted" style={styles.stateText}>
            Sign in to see real conversations from brands, customers, and orders.
          </AppText>
          <Button
            title="Sign in"
            onPress={() => drillDownPush({ pathname: '/(auth)/login', params: { next: '/(tabs)/inbox' } } as any)}
          />
        </View>
      ) : loading && !warmInboxSnapshot ? (
        <MessagesSkeleton bottomPadding={bottomPadding} />
      ) : error && !hasLoadedConversations && !warmInboxSnapshot ? (
        <ScreenState
          kind="server"
          title="Could not load messages"
          message={error}
          onAction={() => void loadConversations('reset')}
        />
      ) : filteredConversations.length === 0 ? (
        <View style={stateContainerStyle}>
          {/* Searching/filtering to nothing is `noResults` (change the query);
              a genuinely empty inbox is `empty` (nothing to change). */}
          <ScreenState
            compact
            kind={isSearching || activeFilter !== 'all' ? 'noResults' : 'empty'}
            emoji={isSearching ? '⌕' : '💬'}
            title={isSearching ? 'No matching messages' : activeFilter === 'unread' ? 'No unread messages' : activeFilter === 'orders' ? 'No order messages' : 'No messages yet'}
            message={
              isSearching
                ? 'Try another real name, message preview, or order reference.'
                : activeFilter === 'all'
                  ? 'Conversations will appear here after a real message is started.'
                  : 'This filter only uses real conversation data already returned by messaging.'
            }
          />
          {error ? (
            <Button title="Retry" size="sm" onPress={() => void loadConversations('reset')} />
          ) : null}
        </View>
      ) : (
        <>
          {error ? (
            <View style={[styles.inlineError, { backgroundColor: theme.colors.surfaceAlt }]}>
              <AppText variant="captionRegular" tone="warning" numberOfLines={2}>
                {error}
              </AppText>
              <Button title="Retry" size="xs" variant="ghost" onPress={() => void loadConversations('reset')} />
            </View>
          ) : null}
          <FlatList
            data={filteredConversations}
            keyExtractor={keyExtractor}
            renderItem={renderConversation}
            contentInset={{ bottom: bottomPadding }}
            scrollIndicatorInsets={{ bottom: bottomPadding }}
            contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={theme.colors.primary} />
            }
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.45}
            ListFooterComponent={listFooter}
            keyboardShouldPersistTaps="handled"
          />
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerBlock: {
    paddingTop: tokens.spacing.md,
  },
  headerRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.lg,
    paddingBottom: tokens.spacing.sm,
  },
  headerTitle: {
    flexShrink: 0,
  },
  searchControl: {
    width: 44,
    alignSelf: 'center',
    marginLeft: 'auto',
  },
  searchControlExpanded: {
    flex: 1,
    width: undefined,
    minWidth: 0,
  },
  listContent: {
    paddingTop: tokens.spacing.sm,
  },
  rowPressable: {
    minHeight: 76,
    position: 'relative',
  },
  /**
   * The accent edge on an unread row. Absolutely positioned so switching a row
   * between read and unread never changes its width — a list that reflows as
   * read receipts land is worse than one with a weak indicator.
   */
  unreadEdge: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingLeft: tokens.spacing.lg,
    paddingRight: tokens.spacing.lg,
    paddingVertical: tokens.spacing.md,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 16,
    overflow: 'hidden',
  },
  avatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spacing.xs,
    paddingBottom: tokens.spacing.md,
    borderBottomWidth: 2,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  nameWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  flexText: {
    flexShrink: 1,
  },
  rowBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  previewWrap: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spacing.xs,
  },
  previewLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    minWidth: 0,
  },
  metaPill: {
    borderRadius: tokens.radius.sm,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
  },
  unreadBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: tokens.spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeletonWrap: {
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.md,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
  },
  skeletonCopy: {
    flex: 1,
    gap: tokens.spacing.sm,
  },
  skeletonTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  stateWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.xl,
  },
  stateText: {
    textAlign: 'center',
  },
  footerLoader: {
    paddingVertical: tokens.spacing.lg,
    alignItems: 'center',
  },
  inlineError: {
    marginHorizontal: tokens.spacing.lg,
    marginBottom: tokens.spacing.sm,
    borderRadius: tokens.radius.lg,
    padding: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
});
