import React, { useCallback, useMemo, useState } from 'react';
import { DEFAULT_CURRENCY, formatMoneyOr } from '@/src/utils/money';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppBackButton } from '@/components/ui/AppBackButton';
import type { AruIconLookupName } from '@/src/icons/aruIconRegistry';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import {
  StudioHeaderActions,
  StudioProfileMenu,
  useStudioProfileMenu,
} from '@/components/studio/StudioHeaderProfile';
import {
  brandFinanceApi,
  type BrandHeldFund,
  type BrandIncomingTransaction,
  type BrandPayoutRow,
} from '@/src/api/BrandFinanceApi';
import { useAuth } from '@/src/auth/AuthContext';
import { canReadPayouts, getActiveBrandId } from '@/src/auth/brandAccess';
import { useCachedQuery, cachePolicies } from '@/src/cache';
import { queryKeys } from '@/src/query/queryKeys';
import { tokens } from '@/src/styles/tokens';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { PayoutRequestSheet } from '@/components/studio/PayoutRequestSheet';
import { PAYOUT_MINIMUM_NGN } from '@/src/features/payouts/payoutAmount';

const MIN_PAYOUT = PAYOUT_MINIMUM_NGN;

// Finance is the one place that shows kobo — payouts reconcile to the exact
// figure. Everywhere else rounds to whole Naira.
const formatMoney = (amount: number, currency = DEFAULT_CURRENCY) =>
  formatMoneyOr(Number(amount || 0), '₦0.00', currency, { withDecimals: true });

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString();
};

const humanize = (value?: string | null) =>
  String(value || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replaceAll('_', ' ')
    .trim() || '—';

const holdTypeLabel = (value?: string | null) => {
  const n = String(value || '').toUpperCase();
  if (n === 'CUSTOM_ORDER') return 'Custom order';
  if (n === 'STANDARD_ORDER') return 'Standard order';
  return humanize(value) || 'Order hold';
};

const stageLabel = (stage?: string | null) => humanize(stage || 'PAYMENT');

/**
 * Returns an AppText TONE, not a colour.
 *
 * This used to hand back `theme.colors.*` and the call sites passed it as
 * `style={{ color }}` — an AppText colour override, which the design system
 * forbids precisely because it lets a screen decide something the text
 * component owns. The tone union already has exactly the four states finance
 * needs, so nothing is lost and the screen no longer touches the palette.
 */
const statusTone = (status: string): 'success' | 'danger' | 'warning' | 'secondary' => {
  const s = status.toUpperCase();
  if (s === 'PAID' || s === 'RELEASED') return 'success';
  if (s.includes('FAIL') || s === 'REJECTED' || s === 'FROZEN') return 'danger';
  if (s.includes('PENDING') || s === 'HELD' || s.includes('PROCESSING')) return 'warning';
  return 'secondary';
};

type BalanceFigure = {
  label: string;
  value: number;
  tone: 'success' | 'primary' | 'default' | 'warning';
  icon: AruIconLookupName;
  note: string;
};

export default function StudioFinanceScreen() {
  const { user } = useAuth();
  const brandId = getActiveBrandId(user);
  const canRead = canReadPayouts(user, brandId);
  return <StudioFinanceContent key={JSON.stringify([user?.id, brandId, canRead])} />;
}

function StudioFinanceContent() {
  const { theme } = useTheme();
  const { standardScreenBottomPadding } = useScreenChrome();
  const toast = useToast();
  const { user } = useAuth();
  const brandId = getActiveBrandId(user);
  const canRead = canReadPayouts(user, brandId);
  const [payoutSheetOpen, setPayoutSheetOpen] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const key = [...queryKeys.brandFinance.bundle(brandId), user?.id];
  const options = { policy: cachePolicies.defaultQuery, enabled: Boolean(brandId) && canRead };
  const balanceQuery = useCachedQuery({
    ...options, key: [...key, 'balance'], fetcher: () => brandFinanceApi.getOverview(brandId!),
  });
  const heldQuery = useCachedQuery({
    ...options, key: [...key, 'held'], fetcher: () => brandFinanceApi.getHeldFunds(brandId!),
  });
  const incomingQuery = useCachedQuery({
    ...options, key: [...key, 'incoming'], fetcher: () => brandFinanceApi.getIncoming(brandId!),
  });
  const payoutsQuery = useCachedQuery({
    ...options, key: [...key, 'payouts'], fetcher: () => brandFinanceApi.getPayouts(brandId!),
  });
  const overview = balanceQuery.data;
  const currency = overview?.currency || 'NGN';
  const available = overview?.availableBalance ?? 0;

  const heldTotal = useMemo(
    () =>
      (heldQuery.data ?? []).reduce(
        (sum, hold) => sum + Number(hold.heldNetAmount || 0),
        0,
      ),
    [heldQuery.data],
  );

  const orderCount = overview?.totalOrders ?? 0;
  const holdCount = overview?.activeEscrowHolds ?? 0;
  const pendingRefunds = overview?.pendingRefundAmount ?? 0;
  const balanceFigures: BalanceFigure[] = [
    {
      label: 'Released',
      value: overview?.releasedBalance ?? 0,
      tone: 'success',
      icon: 'released-funds',
      note: `${orderCount} paid ${orderCount === 1 ? 'order' : 'orders'}`,
    },
    {
      label: 'Reserved',
      value: overview?.reservedPayoutBalance ?? 0,
      tone: 'primary',
      icon: 'reserved-funds',
      note: 'In payout queue',
    },
    {
      label: 'Paid out',
      value: overview?.paidOutBalance ?? 0,
      tone: 'default',
      icon: 'bank-payout',
      note: 'Settled to bank',
    },
    {
      label: 'Held',
      value: heldTotal,
      tone: 'warning',
      icon: 'held-funds',
      note: `${holdCount} active ${holdCount === 1 ? 'hold' : 'holds'}`,
    },
    {
      label: 'Waiting orders',
      value: overview?.queuedCustomHeldAmount ?? 0,
      tone: 'default',
      icon: 'orders',
      note: `${overview?.queuedCustomOrderCount ?? 0} not started · ${overview?.queuedCustomAllocations ?? 0} payout-eligible`,
    },
    ...(pendingRefunds > 0
      ? [
          {
            label: 'Refunds',
            value: pendingRefunds,
            tone: 'warning' as const,
            icon: 'held-funds' as const,
            note: 'Processing',
          },
        ]
      : []),
  ];

  const { refetch: refreshBalance } = balanceQuery;
  const { refetch: refreshHeld } = heldQuery;
  const { refetch: refreshIncoming } = incomingQuery;
  const { refetch: refreshPayouts } = payoutsQuery;
  const refreshSections = useCallback(() => Promise.allSettled([
    refreshBalance({ forceRefresh: true }),
    refreshHeld({ forceRefresh: true }),
    refreshIncoming({ forceRefresh: true }),
    refreshPayouts({ forceRefresh: true }),
  ]), [refreshBalance, refreshHeld, refreshIncoming, refreshPayouts]);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshSections();
    } finally {
      setRefreshing(false);
    }
  }, [refreshSections]);

  const handleRequestPayout = useCallback(() => {
    if (!brandId || !canRead || !overview || balanceQuery.error) return;
    if (available < MIN_PAYOUT) {
      toast.error(`Minimum payout amount is ${formatMoney(MIN_PAYOUT, currency)}`);
      return;
    }
    setPayoutSheetOpen(true);
  }, [available, balanceQuery.error, brandId, canRead, currency, overview, toast]);

  /**
   * Finance is a Studio screen, so it carries the Studio's header.
   *
   * It is native rather than WebView-rendered, and the avatar and profile menu
   * used to be declared inside the WebView screen — so arriving here dropped
   * them and left a brand with no way back to Notifications, My Orders or Staff
   * without first navigating out of Finance.
   */
  const profileMenu = useStudioProfileMenu();
  const studioHeaderRight = (
    <StudioHeaderActions
      avatar={profileMenu.avatar}
      onProfilePress={profileMenu.open}
    />
  );

  if (!brandId) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <Header wrapText
          title="Finance"
          left={<AppBackButton onPress={() => router.back()} />}
          right={studioHeaderRight}
        />
        <View style={styles.centered}>
          <AppText variant="body" tone="secondary">
            No active brand workspace found.
          </AppText>
        </View>
      <StudioProfileMenu
        visible={profileMenu.visible}
        user={profileMenu.user}
        avatar={profileMenu.avatar}
        onClose={profileMenu.close}
        onOpenProfile={profileMenu.openProfile}
        onOpenNotifications={profileMenu.openNotifications}
        onOpenSearch={profileMenu.openSearch}
        onOpenHelp={profileMenu.openHelp}
        onSignOut={profileMenu.handleSignOut}
      />
      </SafeAreaView>
    );
  }

  if (!canRead) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <Header wrapText
          title="Finance"
          left={<AppBackButton onPress={() => router.back()} />}
          right={studioHeaderRight}
        />
        <View style={styles.centered}>
          <AppText variant="body" tone="secondary" style={styles.centerText}>
            You do not have permission to view brand payouts. Ask the brand owner for access.
          </AppText>
        </View>
      <StudioProfileMenu
        visible={profileMenu.visible}
        user={profileMenu.user}
        avatar={profileMenu.avatar}
        onClose={profileMenu.close}
        onOpenProfile={profileMenu.openProfile}
        onOpenNotifications={profileMenu.openNotifications}
        onOpenSearch={profileMenu.openSearch}
        onOpenHelp={profileMenu.openHelp}
        onSignOut={profileMenu.handleSignOut}
      />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <Header wrapText
        title="Finance"
        subtitle="Balances, held funds, and payouts"
        left={<AppBackButton onPress={() => router.back()} />}
        right={studioHeaderRight}
      />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            // Studio now sits inside (tabs), so the floating island overlays the
            // bottom of this screen — reserve the shared clearance for it.
            { paddingBottom: standardScreenBottomPadding },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={Boolean(refreshing)}
              onRefresh={onRefresh}
              tintColor={theme.colors.primary}
            />
          }
        >
          {/* Available balance hero */}
          <View
            style={[
              styles.hero,
              {
                backgroundColor: theme.colors.surfaceCard,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View style={styles.heroTopRow}>
              <View style={styles.heroLabelGroup}>
                <AppText variant="captionBold" tone="secondary" style={styles.heroLabel}>
                  AVAILABLE BALANCE
                </AppText>
                <AppText variant="moneyLarge" tone="itemPrice">
                  {overview ? formatMoney(available, currency) : '—'}
                </AppText>
              </View>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: available >= MIN_PAYOUT
                      ? theme.colors.primarySoft
                      : theme.colors.surfaceAlt,
                    borderColor: available >= MIN_PAYOUT
                      ? theme.colors.primary
                      : theme.colors.border,
                  },
                ]}
              >
                <AppText
                  variant="captionBold"
                  tone={available >= MIN_PAYOUT ? 'primary' : 'secondary'}
                >
                  {!overview
                    ? (balanceQuery.isLoading ? 'Loading balance…' : 'Balance unavailable')
                    : available >= MIN_PAYOUT
                    ? '✓ Ready to withdraw'
                    : `Threshold ${formatMoney(MIN_PAYOUT, currency)}`}
                </AppText>
              </View>
            </View>

            {overview?.negativeBalance ? (
              <AppText variant="caption" tone="danger" style={styles.negativeNotice}>
                Negative balance — new releases will offset recovery automatically.
              </AppText>
            ) : null}

            <View style={styles.threshold}>
              <View style={styles.thresholdLabels}>
                <AppText variant="caption" tone="secondary">
                  {overview ? `${formatMoney(available, currency)} of ${formatMoney(MIN_PAYOUT, currency)}` : 'Payout threshold'}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {overview ? (available >= MIN_PAYOUT ? 'Eligible' : `${formatMoney(MIN_PAYOUT - available, currency)} left`) : '—'}
                </AppText>
              </View>
              <View style={[styles.thresholdTrack, { backgroundColor: theme.colors.surfaceAlt }]}>
                <View style={[styles.thresholdFill, {
                  backgroundColor: available >= MIN_PAYOUT ? theme.colors.success : theme.colors.primary,
                  width: `${Math.min(100, Math.max(0, available / MIN_PAYOUT * 100))}%`,
                }]} />
              </View>
            </View>

            <View style={styles.heroActions}>
              <Button
                title="Request payout"
                variant="brand"
                onPress={handleRequestPayout}
                disabled={!overview || Boolean(balanceQuery.error) || available < MIN_PAYOUT}
              />
              {balanceQuery.error ? <FinanceSectionRetry label="balance" retry={refreshBalance} /> : null}
            </View>

            <View style={styles.figureGrid}>
              {balanceFigures.map((figure, index) => {
                const fullWidth = index >= 4;
                const amount = overview && (figure.label !== 'Held' || heldQuery.data)
                  ? formatMoney(figure.value, currency) : '—';
                return (
                  <View key={figure.label} style={[
                    styles.figure,
                    fullWidth ? styles.figureWide : styles.figureHalf,
                    { backgroundColor: theme.colors.surfaceAlt },
                  ]}>
                    <View style={styles.figureHeading}>
                      <View style={[styles.inlineIconRow, styles.figureLabel]}>
                        <AruIcon name={figure.icon} size={14} />
                        <AppText variant="captionBold" tone="secondary" style={styles.figureLabel}>{figure.label}</AppText>
                      </View>
                      {fullWidth ? <AppText variant="money" tone={figure.tone}>{amount}</AppText> : null}
                    </View>
                    {!fullWidth ? <AppText variant="money" tone={figure.tone}>{amount}</AppText> : null}
                    <AppText variant="caption" tone="muted">{figure.note}</AppText>
                    {index === 4 ? (
                      <AppText variant="caption" tone="muted">
                        Money for waiting custom orders, including queue-jump fees, cannot be withdrawn until the order is Active.
                      </AppText>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>

          <FinanceSection title="Held funds" icon="held-funds" query={heldQuery} message="No funds currently held in escrow." theme={theme}>
            {(heldQuery.data ?? []).map(hold => <HeldCard key={hold.id} hold={hold} theme={theme} />)}
          </FinanceSection>

          <FinanceSection title="Incoming credits" icon="incoming-credits" query={incomingQuery} message="No incoming credits yet." theme={theme}>
            {(incomingQuery.data ?? []).map(tx => <IncomingCard key={tx.id} tx={tx} theme={theme} />)}
          </FinanceSection>

          <FinanceSection title="Payout history" icon="bank-payout" query={payoutsQuery} message="No payout requests yet." theme={theme}>
            {(payoutsQuery.data ?? []).map(payout => <PayoutCard key={payout.id} payout={payout} theme={theme} />)}
          </FinanceSection>
        </ScrollView>
      <StudioProfileMenu
        visible={profileMenu.visible}
        user={profileMenu.user}
        avatar={profileMenu.avatar}
        onClose={profileMenu.close}
        onOpenProfile={profileMenu.openProfile}
        onOpenNotifications={profileMenu.openNotifications}
        onOpenSearch={profileMenu.openSearch}
        onOpenHelp={profileMenu.openHelp}
        onSignOut={profileMenu.handleSignOut}
      />
      {brandId ? (
        <PayoutRequestSheet
          visible={payoutSheetOpen}
          brandId={brandId}
          available={available}
          format={(value) => formatMoney(value, currency)}
          onClose={() => setPayoutSheetOpen(false)}
          onRequested={() => void refreshSections()}
        />
      ) : null}
    </SafeAreaView>
  );
}

function SectionTitle({
  title,
  icon,
  count,
  theme,
}: {
  title: string;
  icon: AruIconLookupName;
  count: number;
  theme: { colors: { surfaceAlt: string; border: string } };
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.inlineIconRow}>
        <AruIcon name={icon} size={18} />
        <AppText variant="subtitle">{title}</AppText>
      </View>
      <View
        style={[
          styles.countBadge,
          {
            backgroundColor: theme.colors.surfaceAlt,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <AppText variant="captionBold" tone="secondary">
          {count}
        </AppText>
      </View>
    </View>
  );
}

function FinanceSectionRetry({ label, retry }: {
  label: string;
  retry: (options?: { forceRefresh?: boolean }) => Promise<unknown>;
}) {
  return <Button title={`Retry ${label}`} variant="secondary" onPress={() => void retry({ forceRefresh: true }).catch(() => {})} />;
}

function FinanceSection({ title, icon, query, message, theme, children }: {
  title: string;
  icon: AruIconLookupName;
  query: {
    data?: unknown[];
    isLoading: boolean;
    error: Error | null;
    refetch: (options?: { forceRefresh?: boolean }) => Promise<unknown>;
  };
  message: string;
  theme: { colors: { surfaceAlt: string; surfaceCard: string; border: string } };
  children: React.ReactNode;
}) {
  const count = query.data?.length ?? 0;
  return (
    <View style={[styles.section, { backgroundColor: theme.colors.surfaceCard, borderColor: theme.colors.border }]}>
      <SectionTitle title={title} icon={icon} count={count} theme={theme} />
      {query.error ? <FinanceSectionRetry label={title.toLowerCase()} retry={query.refetch} /> : null}
      {count > 0 ? (
        <ScrollView nestedScrollEnabled style={styles.sectionScroll} contentContainerStyle={styles.sectionRows}>
          {children}
        </ScrollView>
      ) : !query.error ? (
        <View style={[styles.sectionEmpty, { backgroundColor: theme.colors.surfaceAlt }]}>
          <AppText variant="caption" tone="secondary" accessibilityLiveRegion={query.isLoading ? 'polite' : 'none'}>
            {query.isLoading ? `Loading ${title.toLowerCase()}…` : message}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

function HeldCard({
  hold,
  theme,
}: {
  hold: BrandHeldFund;
  theme: {
    colors: {
      surface: string;
      surfaceAlt: string;
      border: string;
      success: string;
      danger: string;
      warning: string;
      primary: string;
      primarySoft: string;
      textSecondary: string;
    };
  };
}) {
  const [expanded, setExpanded] = useState(false);
  const waiting = hold.queueLane === 'PENDING' || hold.queueLane === 'UP_NEXT';

  const heldAmount = waiting ? hold.heldGrossAmount ?? hold.grossAmount : hold.heldNetAmount;

  return (
    <View style={[styles.insetRow, { backgroundColor: theme.colors.surfaceAlt }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(open => !open)} style={styles.cardTop}>
        <View style={styles.cardHeaderLeft}>
          <AppText variant="captionBold">{hold.title}</AppText>
          <AppText variant="caption" tone="secondary">
            {holdTypeLabel(hold.holdType)}{hold.counterparty ? ` · ${hold.counterparty}` : ''} · {humanize(hold.status)}
          </AppText>
        </View>
        <AppText variant="money" tone="warning">{formatMoney(heldAmount, hold.currency)}</AppText>
      </Pressable>
      {expanded ? <>
      {waiting ? <AppText variant="body" tone="warning">{humanize(hold.queueLane)} - shopper funds are held until Active. Brand earnings released: {formatMoney(0, hold.currency)}.</AppText> : null}
      {waiting && (hold.queueJumpHeldAmount ?? 0) > 0 ? <AppText variant="body" tone="muted">Priority fee held: {formatMoney(hold.queueJumpHeldAmount ?? 0, hold.currency)} (already included in the captured total). The brand share is unavailable before Active.</AppText> : null}
      <View style={styles.amountGrid}>
        <AmountCell
          label={waiting ? "Shopper funds held" : "Held (net)"}
          value={formatMoney(waiting ? hold.heldGrossAmount ?? hold.grossAmount : hold.heldNetAmount, hold.currency)}
          tone="warning"
          theme={theme}
        />
        <AmountCell
          label="Released (net)"
          value={formatMoney(hold.releasedNetAmount, hold.currency)}
          tone="success"
          theme={theme}
        />
        <AmountCell
          label="Gross"
          value={formatMoney(hold.grossAmount, hold.currency)}
          tone="default"
          theme={theme}
        />
        <AmountCell
          label="Commission"
          value={formatMoney(hold.commissionAmount ?? 0, hold.currency)}
          tone="danger"
          theme={theme}
        />
      </View>
      {hold.releaseCondition ? (
        <View
          style={[
            styles.cardFootContainer,
            { backgroundColor: theme.colors.surfaceAlt },
          ]}
        >
          <AppText variant="caption" tone="secondary">
            ⏳ Release rule: {humanize(hold.releaseCondition)}
            {hold.nextReleaseAt ? ` · Eligible ${formatDate(hold.nextReleaseAt)}` : waiting ? ' - Awaiting Active' : ' - Awaiting completion'}
          </AppText>
        </View>
      ) : null}
      </> : null}
    </View>
  );
}

function IncomingCard({
  tx,
  theme,
}: {
  tx: BrandIncomingTransaction;
  theme: {
    colors: {
      surface: string;
      surfaceAlt: string;
      border: string;
      primary: string;
      primarySoft: string;
    };
  };
}) {
  const refType = String(tx.referenceType || '').toUpperCase();
  const typeLabel =
    refType === 'CUSTOMORDER' || refType === 'CUSTOM_ORDER'
      ? 'Custom order'
      : refType === 'ORDER'
        ? 'Standard order'
        : humanize(tx.referenceType) || 'Credit';

  return (
    <View style={[styles.insetRow, { backgroundColor: theme.colors.surfaceAlt }]}>
      <View style={styles.cardTop}>
        <View style={styles.cardHeaderLeft}>
          <AppText variant="captionBold" style={styles.cardTitle}>
            {tx.title || 'Incoming credit'}
          </AppText>
          <AppText variant="caption" tone="secondary">
            {typeLabel} · {stageLabel(tx.stage)}
            {tx.counterparty ? ` · ${tx.counterparty}` : ''}
          </AppText>
        </View>
        <AppText variant="money" tone="success">
          +{formatMoney(tx.netAmount ?? tx.amount, tx.currency)}
        </AppText>
      </View>
      <AppText variant="caption" tone="secondary">
        {formatDate(tx.createdAt)}{tx.commissionAmount ? ` · Commission deducted ${formatMoney(tx.commissionAmount, tx.currency)}` : ''}
      </AppText>
    </View>
  );
}

function PayoutCard({
  payout,
  theme,
}: {
  payout: BrandPayoutRow;
  theme: {
    colors: {
      surface: string;
      surfaceAlt: string;
      border: string;
      success: string;
      danger: string;
      warning: string;
      primary: string;
      primarySoft: string;
      textSecondary: string;
    };
  };
}) {
  return (
    <View style={[styles.insetRow, { backgroundColor: theme.colors.surfaceAlt }]}>
      <View style={styles.cardTop}>
        <AppText variant="money" style={styles.cardTitle}>
          {formatMoney(payout.amount, payout.currency)}
        </AppText>
        <View
          style={[
            styles.badgePill,
            {
              backgroundColor: theme.colors.surfaceAlt,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <AppText variant="captionBold" tone={statusTone(payout.status)}>
            {humanize(payout.status)}
          </AppText>
        </View>
      </View>
      <AppText variant="caption" tone="secondary">
        Requested {formatDate(payout.createdAt)}
        {payout.paidAt ? ` · Paid ${formatDate(payout.paidAt)}` : ''}
      </AppText>
    </View>
  );
}

function AmountCell({
  label,
  value,
  tone = 'default',
  theme,
}: {
  label: string;
  value: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
  theme: { colors: { border: string; surfaceAlt: string } };
}) {
  return (
    <View style={[styles.amountCell, { backgroundColor: theme.colors.surfaceAlt }]}>
      <AppText variant="caption" tone="secondary" style={styles.amountCellLabel}>
        {label.toUpperCase()}
      </AppText>
      <AppText variant="moneySmall" tone={tone}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.sm,
    gap: tokens.spacing.sm,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.spacing.lg,
    gap: tokens.spacing.sm,
  },
  centerText: { textAlign: 'center' },
  hero: {
    borderRadius: tokens.radius.xl,
    borderWidth: 2,
    padding: tokens.spacing.sm,
    gap: tokens.spacing.xs,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  heroLabelGroup: {
    flex: 1,
    gap: 2,
  },
  heroLabel: {
    letterSpacing: 1.2,
  },
  statusPill: {
    borderWidth: 2,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 4,
  },
  negativeNotice: {
    marginTop: 4,
  },
  heroActions: {
    marginTop: tokens.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  threshold: { gap: tokens.spacing.xs, marginTop: tokens.spacing.xs },
  thresholdLabels: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: tokens.spacing.xs },
  thresholdTrack: { height: 4, borderRadius: tokens.radius.full, overflow: 'hidden' },
  thresholdFill: { height: 4, borderRadius: tokens.radius.full },
  figureGrid: { marginTop: tokens.spacing.xs, flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.xs },
  figure: { padding: tokens.spacing.sm, borderRadius: tokens.radius.md, gap: 2 },
  figureHalf: { flexBasis: '45%', flexGrow: 1 },
  figureWide: { flexBasis: '100%' },
  figureHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacing.xs },
  figureLabel: { flexShrink: 1 },
  section: { borderRadius: tokens.radius.xl, borderWidth: 2, padding: tokens.spacing.sm, gap: tokens.spacing.xs },
  sectionEmpty: { borderRadius: tokens.radius.md, padding: tokens.spacing.sm, minHeight: 36, justifyContent: 'center' },
  sectionScroll: { maxHeight: 300 },
  sectionRows: { gap: tokens.spacing.xs },
  sectionHeader: {
    marginBottom: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countBadge: {
    borderWidth: 2,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 2,
  },
  insetRow: { borderRadius: tokens.radius.md, padding: tokens.spacing.sm, gap: tokens.spacing.xs },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  cardHeaderLeft: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    flexShrink: 1,
  },
  badgePill: {
    borderWidth: 2,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  inlineIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  cardFootContainer: {
    marginTop: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
    borderRadius: tokens.radius.sm,
  },
  amountGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.xs,
    marginTop: tokens.spacing.xs,
  },
  amountCell: {
    flexGrow: 1,
    flexBasis: '45%',
    minWidth: 120,
        borderRadius: tokens.radius.md,
    padding: tokens.spacing.sm,
    gap: 2,
  },
  amountCellLabel: {
    letterSpacing: 0.6,
  },
});
