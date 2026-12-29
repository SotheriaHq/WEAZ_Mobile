import { OrderReviewActions } from '@/components/reviews/OrderReviewActions';
import { OrderCheckoutReceipt } from '@/components/orders/OrderCheckoutReceipt';
import { CustomOrderPaymentHistory } from '@/components/orders/CustomOrderPaymentHistory';
import { buyerCustomLifecycle, isWaitingCustomOrder, confirmCustomDeliveryAndContinue, completedStandardDeliveryDestination } from '@/src/features/orders/buyerCustomLifecycle';
import { Header } from '@/components/ui/Header';
import { describeRefund } from '@/src/lib/refundPresentation';
import { useOrderQueueRefresh } from '@/src/features/orders/useOrderQueueRefresh';
import { OrderQueueActions } from '@/components/orders/OrderQueueActions';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StandardDeliveryReportPanel } from '@/components/orders/StandardDeliveryReportPanel';
import { getApiSecurityIdentity, getApiSessionScope } from '@/src/api/httpClient';
import type { DeliveryReportSession } from '@/src/api/StandardDeliveryReportApi';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { backOrNavigate, drillDownPush } from '@/src/utils/mobileNavigation';
import { OrderConversationButton } from '@/components/messaging/OrderConversationButton';
import {
  OrderAttentionPanel,
  type AttentionItem,
} from '@/components/orders/OrderAttentionPanel';
import { OrderScheduleBadge } from '@/components/orders/OrderScheduleBadge';
import { AppBackButton } from '@/components/ui/AppBackButton';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { Skeleton } from '@/components/ui/Skeleton';
import { StableImage } from '@/components/ui/StableImage';
import { BuyerOrdersApi, type BuyerOrderDetail, type BuyerOrderItem } from '@/src/api/BuyerOrdersApi';
import { useAuth } from '@/src/auth/AuthContext';
import { useCachedQuery, cachePolicies } from '@/src/cache';
import { queryKeys } from '@/src/query/queryKeys';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { formatMeasurementLabel } from '@/src/features/sizing/measurementCatalog';
import { readRecommendationSnapshot } from '@/src/utils/sizeRecommendation';
import { formatMoney } from '@/src/utils/money';

function formatCurrency(amount: number, currency = 'NGN') {
  // `formatMoney` returns null for an unformattable amount; the tiles need a
  // string, and an em dash is the honest rendering of "no figure".
  return formatMoney(amount, currency) ?? '—';
}

function formatDate(value?: string | null) {
  if (!value) return '';
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return '';
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function statusTone(status: string) {
  const upper = status.toUpperCase();
  if (upper.includes('COMPLET') || upper.includes('DELIVERED')) return 'success';
  if (upper.includes('DISPUT') || upper.includes('CANCEL') || upper.includes('REJECT') || upper.includes('REFUND')) return 'danger';
  if (upper.includes('PENDING') || upper.includes('PROCESS') || upper.includes('TRANSIT') || upper.includes('READY')) return 'warning';
  return 'neutral';
}

/** `IN_PRODUCTION` is a database value, not a sentence. */
function humanizeToken(value?: string | null) {
  const raw = String(value ?? '').trim();
  if (!raw) return '—';
  if (!/[_A-Z]/.test(raw) || /\s/.test(raw)) return raw;
  return raw
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (character) => character.toUpperCase());
}

/** The stages a buyer sees, in order, so progress can be drawn as a fraction. */
const BUYER_STAGE_ORDER = [
  'ORDER_PLACED',
  'ORDER_RECEIVED',
  'FABRIC_AND_PIECE_PURCHASE_GATHERING',
  'DESIGN_MODE',
  'FINAL_TOUCHES_AND_PACKAGING',
  'READY_FOR_DELIVERY',
];

function stageFraction(stage?: string | null) {
  const index = BUYER_STAGE_ORDER.indexOf(String(stage ?? '').toUpperCase());
  if (index < 0) return null;
  return (index + 1) / BUYER_STAGE_ORDER.length;
}

/**
 * One metric, as an object on the card rather than a line of text on it.
 *
 * The fill, the edge and the radius are what stop four numbers in a row reading
 * as a paragraph — the "everything is flat" complaint. `progress` draws the
 * stage as a bar under the label, because a stage name alone never says how far
 * through it is.
 */
function StatTile({
  label,
  value,
  tone = 'default',
  emphasis = false,
  marker,
  progress,
  money = false,
}: {
  label: string;
  value: string;
  tone?: 'default' | 'primary';
  emphasis?: boolean;
  marker?: string;
  progress?: number | null;
  /** Render the value in the money tier: heavier, tighter, tabular figures. */
  money?: boolean;
}) {
  const { theme } = useTheme();

  return (
    /*
      `tinted`, not a grey fill.

      These tiles were `surfaceAlt` — a blue-grey plate inside a white card,
      which is both the "some containers are grey and some are white" problem
      and, on its own, a flat rectangle with a number on it. The tinted variant
      gives each tile a faint vertical wash of the brand purple: not enough to
      read as a coloured box, enough that the tile has a surface rather than
      being a hole cut in the card.
    */
    <Card variant="tinted" padding="md" style={styles.statTile}>
      <AppText variant="statLabel" tone="muted">
        {label.toUpperCase()}
      </AppText>
      <View style={styles.statValueRow}>
        {marker ? <AppText variant="small">{marker}</AppText> : null}
        <AppText
          variant={money ? 'moneyLarge' : emphasis ? 'h3' : 'bodyBold'}
          tone={money ? 'itemPrice' : tone === 'primary' ? 'primary' : 'default'}
          style={styles.statValueText}
        >
          {value}
        </AppText>
      </View>
      {progress != null ? (
        <View style={[styles.progressTrack, { backgroundColor: theme.colors.primarySoft }]}>
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: theme.colors.primary,
                width: `${Math.round(Math.min(1, Math.max(0.08, progress)) * 100)}%`,
              },
            ]}
          />
        </View>
      ) : null}
    </Card>
  );
}

function canConfirmDelivery(order: BuyerOrderDetail) {
  return order.status.toUpperCase().includes('DELIVERED_PENDING_BUYER_CONFIRMATION');
}

function DetailItemRow({ item }: { item: BuyerOrderItem }) {
  const { theme } = useTheme();
  const recommendationSnapshot = readRecommendationSnapshot(item.sizeRecommendationSnapshot);

  return (
    <View style={[styles.itemRow, { backgroundColor: theme.colors.surfaceAlt }]}> 
      <View style={[styles.itemThumb, { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.border }]}>
        <StableImage
          uri={item.thumbnail ?? undefined}
          containerStyle={styles.itemThumbFill}
          imageStyle={styles.itemThumbFill}
          fallback={
            <View style={[StyleSheet.absoluteFill, styles.thumbFallback]}>
              <AppText variant="captionBold" tone="primary">🧵</AppText>
            </View>
          }
        />
      </View>
      <View style={styles.itemCopy}>
        <AppText variant="bodyBold">{item.productName}</AppText>
        <AppText variant="captionRegular" tone="muted">
          {[`Qty ${item.quantity}`, item.selectedSize ? `Size ${item.selectedSize}` : null, item.selectedColor ? `Color ${item.selectedColor}` : null]
            .filter(Boolean)
            .join(' - ')}
        </AppText>
        {recommendationSnapshot ? (
          <AppText variant="captionRegular" tone={recommendationSnapshot.selectedDiffers ? 'warning' : 'muted'}>
            {recommendationSnapshot.selectedDiffers
              ? `Saved measurements suggested ${recommendationSnapshot.recommendedSize}, but you selected ${item.selectedSize ?? recommendationSnapshot.selectedSize}.`
              : `Recommended size: ${recommendationSnapshot.recommendedSize ?? recommendationSnapshot.selectedSize}${recommendationSnapshot.confidenceText ? ` (${recommendationSnapshot.confidenceText})` : ''}.`}
          </AppText>
        ) : null}
      </View>
      <AppText variant="captionBold" tone="itemPrice">{formatCurrency(item.price)}</AppText>
    </View>
  );
}

export default function BuyerOrderDetailScreen() {
  const { theme } = useTheme();
  const toast = useToast();
  const { status, user } = useAuth();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    orderId?: string | string[];
    kind?: string | string[];
  }>();
  const orderId = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId;
  const kindParam = Array.isArray(params.kind) ? params.kind[0] : params.kind;
  const preferKind =
    kindParam === 'CUSTOM' || kindParam === 'STANDARD'
      ? kindParam
      : undefined;

  const [saving, setSaving] = useState(false);
  // The report uses its own fresh owner read; never authorize it from the
  // existing cache-first order screen when the shopper/session has changed.
  const reportIdentity = getApiSecurityIdentity();
  const reportScope = getApiSessionScope();
  const reportBuyer = status === 'authenticated' ? user?.id : undefined;
  const reportSession: DeliveryReportSession | null = reportBuyer && reportIdentity?.startsWith(`${reportBuyer}:`)
    ? { _authScope: reportScope, _securityIdentity: reportIdentity } : null;
  const reportKey = JSON.stringify([orderId, preferKind, reportBuyer, reportScope, reportIdentity]);
  const reportGeneration = useRef({ key: reportKey, value: 0 });
  if (reportGeneration.current.key !== reportKey) reportGeneration.current = { key: reportKey, value: reportGeneration.current.value + 1 };
  const reportGenerationAtRender = reportGeneration.current.value;
  const reportMounted = useRef(true);
  useEffect(() => { reportMounted.current = true; return () => { reportMounted.current = false; }; }, []);
  const reportRouteCurrent = () => reportMounted.current && reportGeneration.current.value === reportGenerationAtRender;

  // Cache-first: a previously viewed order paints instantly, then revalidates.
  // `prefer` avoids a guaranteed 404 RTT when the notification already knows the kind.
  const orderQuery = useCachedQuery<BuyerOrderDetail>({
    key: queryKeys.orders.detail(orderId, preferKind),
    fetcher: () =>
      BuyerOrdersApi.getById(orderId as string, preferKind ? { prefer: preferKind } : undefined),
    policy: cachePolicies.defaultQuery,
    enabled: status === 'authenticated' && Boolean(orderId),
  });
  const order = orderQuery.data ?? null;
  const loading = orderQuery.isLoading;
  const error = !orderId
    ? 'Order not found.'
    : orderQuery.error
      ? orderQuery.error.message || 'Unable to load this order right now.'
      : null;
  const refetchOrder = orderQuery.refetch;
  const mutateOrder = orderQuery.mutate;
  useOrderQueueRefresh(() => { void refetchOrder({ forceRefresh: true }); }, status === 'authenticated' && Boolean(orderId), orderId);
  const load = useCallback(() => {
    void refetchOrder({ forceRefresh: true });
  }, [refetchOrder]);

  /**
   * A request for more time waiting on this shopper.
   *
   * Nothing on this screen mentioned extensions before, which is why tapping
   * "your maker needs more time" landed somewhere with no answer to give.
   */
  const openExtension = useMemo(() => {
    if (!order || order.kind !== 'CUSTOM') return null;
    return (
      order.extensionRequests.find((entry) => entry.buyerResponseStatus === 'OPEN') ??
      null
    );
  }, [order]);

  /** ARU's own notes on the order — read-only, no reply path. */
  const adminNotices = useMemo(() => {
    if (!order || order.kind !== 'CUSTOM') return [];
    return order.timelineEvents
      .filter((event) => {
        if (event.actorType.toUpperCase() !== 'ADMIN') return false;
        const type = event.eventType.toUpperCase();
        if (type === 'ADMIN_NOTICE_SENT') {
          const audience = String(event.payload.audience ?? '').toUpperCase();
          // A note written to the brand alone is not the shopper's to read.
          return audience === 'BUYER' || audience === 'BOTH';
        }
        return type === 'ADMIN_INTERVENTION_RESOLVED';
      })
      .slice(0, 5);
  }, [order]);

  const interventionOpen = Boolean(
    order?.kind === 'CUSTOM' &&
      order.adminInterventionAt &&
      !order.adminInterventionResolvedAt,
  );

  /** The shopper's own open lateness complaint — the only kind they can close. */
  const openDelayDispute = useMemo(() => {
    if (!order || order.kind !== 'CUSTOM') return null;
    return (
      order.disputes.find(
        (entry) =>
          (entry.reasonType === 'UNREASONABLE_DELAY' ||
            entry.reasonType === 'NON_DELIVERY') &&
          entry.status !== 'CLOSED' &&
          entry.status !== 'RESOLVED',
      ) ?? null
    );
  }, [order]);

  const waitingForActive = Boolean(order?.kind === 'CUSTOM' && isWaitingCustomOrder(order.status, order.paymentStatus, order.queue?.lane));
  const handleReportDelay = useCallback(async () => {
    if (!order || order.kind !== 'CUSTOM' || saving || waitingForActive) return;
    setSaving(true);
    try {
      const updated = await BuyerOrdersApi.reportDelay(order.id, {
        basis: order.delayDispute.basis,
        description:
          order.delayDispute.basis === 'DELIVERY'
            ? 'This order has passed its delivery date and has not arrived.'
            : 'This order has passed its production date without an update.',
      });
      mutateOrder(() => updated);
      toast.success('Reported. ARU is reviewing this with your maker.');
    } catch (reportError: any) {
      toast.error(
        reportError?.response?.data?.message ||
          'That report could not be sent. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }, [order, saving, toast, mutateOrder, waitingForActive]);

  /**
   * A settlement this shopper has been asked to agree to.
   *
   * Only one that binds the BUYER: a proposal awaiting the brand is not this
   * screen's business, and offering it here would put a decision in front of
   * someone it does not belong to.
   */
  const proposalDispute = useMemo(() => {
    if (!order || order.kind !== 'CUSTOM') return null;
    return (
      order.disputes.find(
        (entry) =>
          entry.status === 'AWAITING_PARTY_CONSENT' &&
          entry.proposal != null &&
          (entry.proposal.consentBy === 'BUYER' ||
            entry.proposal.consentBy === 'BOTH') &&
          !entry.proposal.buyerConsentAt &&
          !entry.proposal.buyerDeclinedAt,
      ) ?? null
    );
  }, [order]);

  const handleRespondToProposal = useCallback(
    async (accept: boolean) => {
      if (!order || order.kind !== 'CUSTOM' || !proposalDispute || saving) return;
      setSaving(true);
      try {
        const updated = await BuyerOrdersApi.respondToDisputeProposal(
          order.id,
          proposalDispute.id,
          accept,
        );
        mutateOrder(() => updated);
        toast.success(
          accept
            ? 'Agreed. We have told your maker.'
            : 'Thanks — ARU is picking this back up with your maker.',
        );
      } catch (respondError: any) {
        toast.error(
          respondError?.response?.data?.message ||
            'That answer could not be saved. Please try again.',
        );
      } finally {
        setSaving(false);
      }
    },
    [order, proposalDispute, saving, toast, mutateOrder],
  );

  const handleCloseDelayDispute = useCallback(async () => {
    if (!order || order.kind !== 'CUSTOM' || !openDelayDispute || saving) return;
    setSaving(true);
    try {
      const updated = await BuyerOrdersApi.closeDelayDispute(
        order.id,
        openDelayDispute.id,
      );
      mutateOrder(() => updated);
      toast.success('Closed. Thanks for letting us know.');
    } catch (closeError: any) {
      toast.error(
        closeError?.response?.data?.message ||
          'That could not be closed right now. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }, [order, openDelayDispute, saving, toast, mutateOrder]);

  const handleAckNotices = useCallback(async () => {
    if (!order || order.kind !== 'CUSTOM' || saving) return;
    setSaving(true);
    try {
      const updated = await BuyerOrdersApi.ackAdminNotices(order.id);
      mutateOrder(() => updated);
    } catch {
      toast.error('Could not update these notices. Please try again.');
    } finally {
      setSaving(false);
    }
  }, [order, saving, toast, mutateOrder]);

  /**
   * Everything waiting on the shopper, in one list, worst first.
   *
   * Assembled here rather than rendered inline so the screen shows a single
   * summary row instead of a column of outlined boxes, and so the severity
   * ordering lives in one place. The panel sorts by tone; this decides what
   * each state's tone, wording and action are.
   */
  const attentionItems = useMemo<AttentionItem[]>(() => {
    if (!order) return [];
    const items: AttentionItem[] = [];

    if (openExtension) {
      items.push({
        id: `extension:${openExtension.id}`,
        tone: 'primary',
        marker: '⏳',
        title: `${order.brandName} needs ${openExtension.requestedExtraDays} more day${
          openExtension.requestedExtraDays === 1 ? '' : 's'
        }`,
        body: openExtension.reason || 'Your maker has asked for more time.',
        meta: openExtension.respondByAt
          ? `Answer by ${formatDate(openExtension.respondByAt)}`
          : undefined,
        action: {
          label: 'Review the request',
          onPress: () =>
            drillDownPush(
              `/orders/extension/${openExtension.id}?orderId=${order.id}` as never,
            ),
        },
      });
    }

    /*
      A proposed settlement outranks everything else.

      It is the only item in this list where ARU is waiting on the SHOPPER
      rather than the other way round, so it carries the top tone and sits
      above the delay states that would otherwise just say "we're on it".
    */
    if (proposalDispute?.proposal) {
      const { proposal } = proposalDispute;
      const days = proposal.extraDays ?? 0;
      items.push({
        id: `proposal:${proposalDispute.id}`,
        tone: 'primary',
        marker: '🤝',
        title: 'A way to settle this',
        body:
          proposal.resolution === 'MEDIATED_EXTENSION'
            ? `ARU suggests giving your maker ${days} more day${days === 1 ? '' : 's'}. Your delivery date moves by the same amount. Saying no does not close your dispute — it goes back to the person handling it.`
            : proposal.resolution === 'REMAKE'
              ? 'ARU suggests your maker remakes the piece. Saying no does not close your dispute — it goes back to the person handling it.'
              : 'ARU has proposed a way to settle this order. Saying no does not close your dispute.',
        meta: proposal.note ? `“${proposal.note}” — ARU` : undefined,
        action: {
          label: 'Yes, that works',
          loading: saving,
          onPress: () => void handleRespondToProposal(true),
        },
        secondaryAction: {
          label: 'No — keep looking at it',
          loading: saving,
          onPress: () => void handleRespondToProposal(false),
        },
      });
    }

    if (order.kind === 'CUSTOM') {
      if (openDelayDispute) {
        items.push({
          id: `delay:${openDelayDispute.id}`,
          tone: 'warning',
          marker: '🛟',
          title: 'Delay reported',
          body:
            'Your order is still live and your maker has been told to keep working. ARU will be in touch here.',
          action: {
            label: 'It arrived — close this',
            loading: saving,
            onPress: () => void handleCloseDelayDispute(),
          },
        });
      } else if (!waitingForActive && order.delayDispute.eligible) {
        items.push({
          id: 'delay:eligible',
          tone: 'danger',
          marker: '🚩',
          title:
            order.delayDispute.basis === 'DELIVERY'
              ? 'This order is past its delivery date'
              : 'This order is past its production date',
          // The reassurance goes BEFORE the button, every time. Without it
          // "report a problem" reads as "cancel my order", which it is not.
          body:
            'If your maker has not explained the delay, bring ARU in. This does not cancel or refund your order — it freezes their payment and puts a person on it.',
          action: {
            label: 'Report the delay',
            loading: saving,
            onPress: () => void handleReportDelay(),
          },
        });
      } else if (!waitingForActive && order.delayDispute.reason === 'WITHIN_GRACE') {
        items.push({
          id: 'delay:grace',
          tone: 'neutral',
          marker: '⏳',
          title: 'Running a little late',
          body:
            'Your maker is just past the production date. Message them first — you can bring ARU in shortly if nothing moves.',
        });
      }
    }

    if (interventionOpen) {
      items.push({
        id: 'intervention',
        tone: 'warning',
        marker: '🛟',
        title: 'ARU is reviewing this order',
        body:
          'Someone at ARU is working on this with your maker. You will hear from us here.',
      });
    }

    adminNotices.forEach((notice) => {
      const body = typeof notice.payload.note === 'string' ? notice.payload.note : '';
      items.push({
        id: `notice:${notice.id}`,
        tone: 'neutral',
        marker: '📣',
        title: 'Note from ARU',
        body: body || 'ARU updated this order.',
        meta: formatDate(notice.createdAt),
      });
    });

    if (
      order.kind === 'CUSTOM' &&
      order.hasUnreadBuyerAdminNotice &&
      adminNotices.length > 0
    ) {
      items.push({
        id: 'notice:ack',
        tone: 'neutral',
        marker: '✅',
        title: 'Mark these as read',
        body: 'This is a read-only channel — you do not need to reply.',
        action: {
          label: 'Mark as read',
          loading: saving,
          onPress: () => void handleAckNotices(),
        },
      });
    }

    return items;
  }, [
    order,
    openExtension,
    openDelayDispute,
    proposalDispute,
    handleRespondToProposal,
    interventionOpen,
    adminNotices,
    saving,
    handleCloseDelayDispute,
    handleReportDelay,
    waitingForActive,
    handleAckNotices,
  ]);

  /** The measurement snapshot, as labelled tiles. Six fit a phone comfortably. */
  const measurementTiles = useMemo(() => {
    if (!order || order.kind !== 'CUSTOM') return [];
    return Object.entries(order.measurementSnapshot)
      .filter(([, value]) => value !== null && value !== undefined && value !== '')
      .map(([key, value]) => ({
        key,
        label: formatMeasurementLabel(key),
        value: String(value),
      }));
  }, [order]);

  const progressFraction = useMemo(
    () => (order?.kind === 'CUSTOM' ? stageFraction(order.currentProgressStage) : null),
    [order],
  );

  const paymentSettled = Boolean(order && order.paymentStatus.toUpperCase() === 'PAID');

  const confirmable = useMemo(() => Boolean(order && canConfirmDelivery(order)), [order]);
  const heroThumbnail = order?.kind === 'STANDARD'
    ? order.items[0]?.thumbnail ?? null
    : order?.sourcePrimaryMediaUrl ?? null;

  const handleConfirmDelivery = useCallback(async () => {
    if (!order || !confirmable || saving) return;

    setSaving(true);
    try {
      if (order.kind === 'CUSTOM') {
        await confirmCustomDeliveryAndContinue(order.id, () => BuyerOrdersApi.confirmDelivery(order), (destination) => {
          toast.success('Delivery confirmed. Your order is complete.');
          router.replace(destination);
        });
      } else {
        const updated = await BuyerOrdersApi.confirmDelivery(order);
        if (updated.kind !== 'STANDARD') throw new Error('Delivery confirmation was not verified.');
        const destination = completedStandardDeliveryDestination(order.id, updated);
        toast.success('Delivery confirmed. Your order is complete.');
        router.replace(destination);
      }
    } catch {
      toast.error('Delivery could not be confirmed. Refresh the order and check its status before trying again.');
    } finally {
      setSaving(false);
    }
  }, [order, confirmable, saving, toast]);

  if (status !== 'authenticated') {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <Header wrapText title="Order details" left={<AppBackButton fallbackHref="/orders" />} />
        <View style={styles.centerWrap}>
          <Card padding="lg" style={styles.emptyCard}>
            <AppText variant="subtitle">Sign in required</AppText>
            <AppText variant="body" tone="muted" style={styles.centerText}>
              Open your order history after you sign in.
            </AppText>
            <Button title="Sign in" onPress={() => drillDownPush('/(auth)/login' as any)} />
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <Header wrapText title="Order details" left={<AppBackButton fallbackHref="/orders" />} />
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
          <Card padding="lg" style={styles.heroCard}>
            <View style={styles.heroTop}>
              <View style={styles.badgeRow}>
                <Skeleton width={84} height={24} borderRadius={12} />
                <Skeleton width={72} height={24} borderRadius={12} />
              </View>
              <Skeleton width={76} height={16} borderRadius={8} />
            </View>

            <View style={styles.heroTitleRow}>
              <Skeleton width={56} height={56} borderRadius={18} />
              <View style={styles.heroCopy}>
                <Skeleton width="72%" height={20} borderRadius={6} />
                <Skeleton width="46%" height={14} borderRadius={6} />
              </View>
            </View>

            <View style={styles.summaryGrid}>
              <View style={styles.summaryCell}><Skeleton width="40%" height={12} borderRadius={6} /><Skeleton width="75%" height={18} borderRadius={6} /></View>
              <View style={styles.summaryCell}><Skeleton width="40%" height={12} borderRadius={6} /><Skeleton width="70%" height={18} borderRadius={6} /></View>
              <View style={styles.summaryCell}><Skeleton width="44%" height={12} borderRadius={6} /><Skeleton width="68%" height={18} borderRadius={6} /></View>
              <View style={styles.summaryCell}><Skeleton width="38%" height={12} borderRadius={6} /><Skeleton width="66%" height={18} borderRadius={6} /></View>
            </View>
          </Card>

          <Card padding="lg" style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Skeleton width={110} height={16} borderRadius={6} />
              <Skeleton width={76} height={14} borderRadius={6} />
            </View>
            <View style={styles.sectionList}>
              <Skeleton width="100%" height={54} borderRadius={14} />
              <Skeleton width="100%" height={54} borderRadius={14} />
              <Skeleton width="100%" height={54} borderRadius={14} />
            </View>
          </Card>

          <Card padding="lg" style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Skeleton width={90} height={16} borderRadius={6} />
              <Skeleton width={120} height={14} borderRadius={6} />
            </View>
            <View style={styles.sectionList}>
              <Skeleton width="100%" height={54} borderRadius={14} />
              <Skeleton width="100%" height={54} borderRadius={14} />
              <Skeleton width="100%" height={54} borderRadius={14} />
            </View>
          </Card>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!order || error) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <Header wrapText title="Order details" left={<AppBackButton fallbackHref="/orders" />} />
        <View style={styles.centerWrap}>
          <Card padding="lg" style={styles.emptyCard}>
            <AppText variant="subtitle">Could not load order</AppText>
            <AppText variant="body" tone="muted" style={styles.centerText}>{error || 'This order is unavailable.'}</AppText>
            <Button title="Retry" onPress={() => void load()} />
            <Button title="Back to orders" variant="secondary" onPress={() => backOrNavigate('/orders' as any)} />
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  const tone = statusTone(order.status);
  const statusDotColor =
    tone === 'danger'
      ? theme.colors.danger
      : tone === 'success'
        ? theme.colors.success
        : tone === 'warning'
          ? theme.colors.warning
          : theme.colors.primary;
  const statusTextTone =
    tone === 'danger' ? 'danger' : tone === 'success' ? 'success' : 'default';
  const summaryLabel = order.kind === 'STANDARD' ? 'Standard order' : 'Custom order';
  const lifecycle = order.kind === 'CUSTOM' ? buyerCustomLifecycle(order.status, order.paymentStatus, order.queue?.lane) : null;
  const progressLabel = order.kind === 'STANDARD' ? order.status : order.currentProgressStage || order.status;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <Header wrapText title="Order details" subtitle={summaryLabel} left={<AppBackButton fallbackHref="/orders" />} />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
        {/*
          One row, not a stack of bordered boxes. Everything waiting on the
          shopper — a request for more time, a lateness state, ARU's notes —
          is collected and summarised here, and the detail opens in a sheet.
          See `OrderAttentionPanel` for why.
        */}
        <OrderAttentionPanel items={attentionItems} />

        {/*
          The overview, as one card with depth rather than four flat rows.

          Three things carry the weight: the piece's own image at a size worth
          looking at, a status pill that states the stage instead of printing a
          raw enum in caption grey, and four metric TILES — each with its own
          fill and edge, so the numbers read as objects on the card instead of
          text floating on it.
        */}
        <Card variant="elevated" padding="lg" style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.badgeRow}>
              <View style={styles.pill}>
                <LiquidGlassFill glassRole="brandSoft" borderRadius={tokens.radius.full} />
                <AppText variant="badgeLabel" tone="primary">{order.kind === 'STANDARD' ? 'Standard' : 'Custom'}</AppText>
              </View>
              <View style={styles.pill}>
                <LiquidGlassFill glassRole="control" borderRadius={tokens.radius.full} />
                <AppText variant="badgeLabel" tone="muted">Buyer view</AppText>
              </View>
            </View>
            <View style={styles.statusPill}>
              <LiquidGlassFill glassRole="control" borderRadius={tokens.radius.full} />
              <View style={[styles.statusDot, { backgroundColor: statusDotColor }]} />
              <AppText variant="badgeLabel" tone={statusTextTone}>
                {lifecycle?.label ?? humanizeToken(order.status)}
              </AppText>
            </View>
          </View>

          <View style={styles.heroTitleRow}>
            <View style={[styles.heroThumb, { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.primary }]}>
              <StableImage
                uri={heroThumbnail ?? undefined}
                containerStyle={styles.heroThumbFill}
                imageStyle={styles.heroThumbFill}
                fallback={
                  <View style={[StyleSheet.absoluteFill, styles.thumbFallback]}>
                    <AppText variant="subtitle">{order.kind === 'STANDARD' ? '🧵' : '✂️'}</AppText>
                  </View>
                }
              />
            </View>
            <View style={styles.heroCopy}>
              <AppText variant="h2">{order.title}</AppText>
              <AppText variant="small" tone="muted">{order.brandName}</AppText>
            </View>
          </View>

          <View style={styles.summaryGrid}>
            <StatTile label="Amount" value={formatCurrency(order.amount, order.currency)} money />
            <StatTile label="Placed" value={formatDate(order.createdAt) || '—'} />
            <StatTile
              label={lifecycle ? 'Order status' : 'Production progress'}
              value={lifecycle?.label ?? humanizeToken(progressLabel ?? 'Placed')}
              tone="primary"
              progress={lifecycle ? null : progressFraction}
            />
            <StatTile
              label="Payment"
              value={humanizeToken(order.paymentStatus)}
              marker={paymentSettled ? '✅' : '⏳'}
            />
          </View>
        </Card>

        {order.kind === 'CUSTOM' ? <OrderQueueActions order={order} onChange={mutateOrder} onRefresh={() => { void refetchOrder({ forceRefresh: true }); }} /> : null}
        {order.kind === 'STANDARD' ? (() => {
          const value = order.financeBreakdown?.refund;
          const refund = describeRefund(value && typeof value === 'object' ? (value as Record<string, unknown>).status : null);
          return refund ? (
            <View accessibilityLiveRegion="polite" style={styles.sectionList}>
              <AppText variant="cardTitle">{refund.title}</AppText>
              <AppText variant="body">{refund.description}</AppText>
            </View>
          ) : null;
        })() : null}
        <OrderConversationButton orderId={order.id} kind={order.kind} brandName={order.brandName} />

        {paymentSettled && ((order.kind === 'CUSTOM' && order.status === 'COMPLETED') || (order.kind === 'STANDARD' && order.status === 'DELIVERED'))
          ? <OrderReviewActions key={order.id} scope={order.kind === 'CUSTOM' ? { customOrderId: order.id } : { orderId: order.id }} /> : null}

        {order.kind === 'STANDARD' && order.id === orderId && reportBuyer && reportSession ? (
          <StandardDeliveryReportPanel key={`${reportBuyer}:${order.id}:${reportScope}`} orderId={order.id}
            buyerId={reportBuyer} session={reportSession} isCurrentRoute={reportRouteCurrent} />
        ) : null}

        {confirmable ? (
          <Button title={saving ? 'Confirming…' : 'Confirm delivery'} onPress={() => void handleConfirmDelivery()} disabled={saving} />
        ) : null}

        <Card variant="elevated" padding="lg" style={styles.sectionCard}>
          <View style={[styles.sectionHeader, styles.sectionHeaderRule, { borderBottomColor: theme.colors.border }]}>
            <View style={styles.sectionHeaderCopy}>
              <AppText variant="cardTitle">Order items</AppText>
              {order.kind === 'CUSTOM' ? (
                <AppText variant="captionRegular" tone="muted">
                  Source: {order.sourceType} · {order.sourceId}
                </AppText>
              ) : null}
            </View>
            <View style={[styles.countChip, { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border }]}>
              <AppText variant="badgeLabel" tone="muted">
                {order.kind === 'STANDARD' ? order.itemCount : order.measurementCount}{' '}
                {order.kind === 'STANDARD' ? 'item' : 'measurement'}
                {(order.kind === 'STANDARD' ? order.itemCount : order.measurementCount) === 1 ? '' : 's'}
              </AppText>
            </View>
          </View>

          {order.kind === 'STANDARD' ? (
            order.items.length > 0 ? (
              <View style={styles.sectionList}>
                {order.items.map((item) => <DetailItemRow key={item.id} item={item} />)}
              </View>
            ) : (
              <AppText variant="body" tone="muted">This order does not include line items in the mobile payload.</AppText>
            )
          ) : (
            <>
              {/*
                The measurements themselves, not a count of them.
                `measurementSnapshot` has been in the payload all along and the
                screen only ever said "6 points" — the one thing a shopper
                opening a bespoke order wants to check is what the maker is
                cutting to.
              */}
              {measurementTiles.length > 0 ? (
                <>
                  <AppText variant="captionRegular" tone="muted">Units were not recorded for this order.</AppText>
                  <View style={styles.measurementGrid}>
                    {measurementTiles.map((entry) => (
                      <View
                        key={entry.key}
                        style={[
                          styles.measurementTile,
                          { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                        ]}
                      >
                        <AppText variant="statLabel" tone="muted">
                          {entry.label.toUpperCase()}
                        </AppText>
                        <AppText variant="bodyBold">{entry.value}</AppText>
                      </View>
                    ))}
                  </View>
                </>
              ) : (
                <AppText variant="body" tone="muted">
                  No measurement values are stored on this order.
                </AppText>
              )}

              <View
                style={[
                  styles.promiseRow,
                  { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                ]}
              >
                <View style={styles.promiseCopy}>
                  <AppText variant="statLabel" tone="muted">DELIVERY PROMISE</AppText>
                  <AppText variant="bodyBold">
                    {waitingForActive ? 'Begins when Active' : formatDate(
                      order.promisedDeliveryAt ?? order.schedule.expectedDeliveryAt,
                    ) || 'Pending'}
                  </AppText>
                  {!waitingForActive && order.originalPromisedDeliveryAt ? (
                    <AppText variant="captionRegular" tone="muted">
                      Originally {formatDate(order.originalPromisedDeliveryAt)}
                    </AppText>
                  ) : !waitingForActive && order.schedule.deliveryEstimated ? (
                    // A date worked out from the brand's published lead times
                    // is not a promise they made on this order. Say which it is.
                    <AppText variant="captionRegular" tone="muted">
                      Estimated from this brand's stated turnaround
                    </AppText>
                  ) : null}
                </View>
                {!waitingForActive && order.schedule.deliveryCountdown ? (
                  <OrderScheduleBadge
                    schedule={{ ...order.schedule, ...order.schedule.deliveryCountdown, estimated: false }}
                    variant="detail"
                  />
                ) : !waitingForActive && (order.schedule.state === 'DELIVERED' || order.schedule.state === 'CLOSED') ? (
                  <OrderScheduleBadge schedule={{ ...order.schedule, estimated: false }} variant="detail" />
                ) : null}
              </View>
            </>
          )}
        </Card>

        {order.kind === 'STANDARD' && paymentSettled ? <OrderCheckoutReceipt reference={order.paymentReference}/> : null}
        {order.kind === 'CUSTOM' && status === 'authenticated' && user?.id ? <CustomOrderPaymentHistory key={`${user.id}:${order.id}`} orderId={order.id} /> : null}

        <Card padding="lg" style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <AppText variant="bodyBold">Status</AppText>
            <AppText variant="captionRegular" tone="muted">Latest buyer-visible state</AppText>
          </View>
          <View style={styles.sectionList}>
            <View style={[styles.metaBlock, { backgroundColor: theme.colors.surfaceAlt }]}> 
              <AppText variant="captionRegular" tone="muted">Order ID</AppText>
              <AppText variant="bodyBold">#{order.id.toUpperCase()}</AppText>
            </View>
            <View style={[styles.metaBlock, { backgroundColor: theme.colors.surfaceAlt }]}> 
              <AppText variant="captionRegular" tone="muted">Payment status</AppText>
              <AppText variant="bodyBold">{order.paymentStatus}</AppText>
            </View>
            <View style={[styles.metaBlock, { backgroundColor: theme.colors.surfaceAlt }]}> 
              <AppText variant="captionRegular" tone="muted">Last updated</AppText>
              <AppText variant="bodyBold">{formatDate(order.updatedAt || order.createdAt)}</AppText>
            </View>
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
    borderBottomWidth: 0,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  content: {
    padding: tokens.spacing.md,
    gap: tokens.spacing.md,
  },
  centerWrap: {
    flex: 1,
    padding: tokens.spacing.md,
    justifyContent: 'center',
  },
  centerText: {
    textAlign: 'center',
  },
  emptyCard: {
    gap: tokens.spacing.md,
    alignItems: 'center',
  },
  heroCard: {
    gap: tokens.spacing.md,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    borderRadius: tokens.radius.full,
    overflow: 'hidden',
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.xs,
    maxWidth: '55%',
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statTile: {
    flexBasis: '48%',
    flexGrow: 1,
    minWidth: 0,
    // Border, radius and padding now come from ; only the layout is
    // the tile's own business.
    gap: tokens.spacing.xs,
  },
  statValueRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs },
  statValueText: { flexShrink: 1 },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: tokens.spacing.xs,
  },
  progressFill: { height: '100%', borderRadius: 2 },
  sectionHeaderCopy: { flex: 1, minWidth: 0, gap: 2 },
  sectionHeaderRule: {
    borderBottomWidth: 2,
    paddingBottom: tokens.spacing.md,
  },
  countChip: {
    borderWidth: 2,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.xs,
  },
  measurementGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  measurementTile: {
    flexBasis: '31%',
    flexGrow: 1,
    minWidth: 0,
    alignItems: 'center',
        borderRadius: tokens.radius.sm,
    paddingVertical: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.xs,
    gap: 2,
  },
  promiseRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
        borderRadius: tokens.radius.md,
    padding: tokens.spacing.md,
  },
  promiseCopy: { flex: 1, minWidth: 0, gap: 2 },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.xs,
    flex: 1,
  },
  // Badges are borderless Strong Lens glass.
  pill: {
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 4,
    borderRadius: tokens.radius.full,
    overflow: 'hidden',
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  heroThumb: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 2,
  },
  heroThumbFill: {
    width: '100%',
    height: '100%',
  },
  heroCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  summaryCell: {
    flexBasis: '48%',
    flexGrow: 1,
    minWidth: 0,
    padding: tokens.spacing.sm,
    borderRadius: tokens.radius.lg,
    backgroundColor: tokens.scrim(0.03),
  },
  sectionCard: {
    gap: tokens.spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  sectionList: {
    gap: tokens.spacing.sm,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    padding: tokens.spacing.sm,
    borderRadius: tokens.radius.lg,
      },
  itemThumb: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 2,
  },
  itemThumbFill: {
    width: '100%',
    height: '100%',
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemCopy: {
    flex: 1,
    minWidth: 0,
  },
  metaBlock: {
    borderRadius: tokens.radius.lg,
    padding: tokens.spacing.sm,
    gap: 2,
  },
});
