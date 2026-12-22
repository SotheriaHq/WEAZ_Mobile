import { CustomOrderPriceBreakdown } from '@/components/orders/CustomOrderPriceBreakdown';
import { CurrencyChargeNote, PriceEstimateText } from '@/components/currency/PriceEstimateText';
import { Card } from '@/components/ui/Card';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { StableImage } from '@/components/ui/StableImage';
import {
  MobileStoreApi,
  type CartState,
  type CustomBagState,
} from '@/src/api/StoreApi';
import { useBagCount } from '@/src/features/bagging/BagCountContext';
import { formatMarketPrice } from '@/src/features/market/marketUtils';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { navPerf } from '@/src/utils/navPerf';

type Props = {
  visible: boolean;
  onClose: () => void;
};

function BagLineRow({
  thumbnail,
  title,
  brandName,
  meta,
  warning,
  price,
  action,
  breakdown,
  detailLabel,
}: {
  thumbnail: string | null;
  title: string;
  brandName: string | null;
  meta: string;
  warning?: string | null;
  price: string | null;
  action?: React.ReactNode;
  breakdown?: React.ReactNode;
  detailLabel?: string;
}) {
  const { theme } = useTheme();
  const [detailsOpen, setDetailsOpen] = useState(false);
  return (
    <Card padding="md"
      style={[
        styles.lineRow,
        { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
      ]}
    >
      {thumbnail ? (
        <StableImage uri={thumbnail} containerStyle={styles.lineThumb} imageStyle={styles.lineThumb} />
      ) : (
        <View style={[styles.lineThumb, styles.lineThumbFallback, { backgroundColor: theme.colors.surface }]}>
          <AruIcon name="bag" size={22} active />
        </View>
      )}
      <View style={styles.lineCopy}>
        <AppText variant="bodyBold">{title}</AppText>
        {brandName ? (
          <AppText variant="caption" tone="muted">{brandName}</AppText>
        ) : null}
        <AppText variant="caption" tone="muted">{meta}</AppText>
        {warning ? (
          <AppText variant="caption" tone="secondary">{warning}</AppText>
        ) : null}
        {detailLabel ? <Button title={detailsOpen ? 'Hide details' : detailLabel} size="sm" variant="outline" onPress={() => setDetailsOpen((open) => !open)} /> : null}
        {!detailLabel || detailsOpen ? breakdown : null}
        {action ? <View style={styles.lineAction}>{action}</View> : null}
      </View>
      {price ? <AppText variant="moneySmall" tone="itemPrice">{price}</AppText> : null}
    </Card>
  );
}

export default function MyBagSheet({ visible, onClose }: Props) {
  const { theme } = useTheme();
  const { count, loading, refreshGlobalBagCount } = useBagCount();
  const [linesLoading, setLinesLoading] = useState(false);
  const [cart, setCart] = useState<CartState | null>(null);
  const [customBag, setCustomBag] = useState<CustomBagState | null>(null);
  const [relockingSessionId, setRelockingSessionId] = useState<string | null>(null);
  const [relockError, setRelockError] = useState<string | null>(null);
  const hasItems = count.combinedCount > 0;

  const loadLines = useCallback(async () => {
    setLinesLoading(true);
    try {
      const [cartResult, customResult] = await Promise.allSettled([
        MobileStoreApi.getCart(),
        MobileStoreApi.listCustomBag(),
      ]);
      if (cartResult.status === 'fulfilled') setCart(cartResult.value);
      if (customResult.status === 'fulfilled') setCustomBag(customResult.value);
    } finally {
      setLinesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) void loadLines();
    if (!visible) setRelockError(null);
  }, [visible, loadLines]);

  const handleRelock = useCallback(
    async (sessionId: string) => {
      setRelockingSessionId(sessionId);
      setRelockError(null);
      try {
        const updated = await MobileStoreApi.relockCustomBagLine(sessionId);
        if (updated) {
          setCustomBag((current) =>
            current
              ? {
                  ...current,
                  items: current.items.map((item) =>
                    item.sessionId === sessionId ? updated : item,
                  ),
                }
              : current,
          );
        } else {
          await loadLines();
        }
      } catch (error) {
        const message =
          (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
        setRelockError(
          message === 'MANUAL_QUOTE_REQUIRED'
            ? 'This request needs a manual quote — reopen it to continue.'
            : message || 'Unable to refresh this price lock. Try again.',
        );
      } finally {
        setRelockingSessionId(null);
      }
    },
    [loadLines],
  );

  const standardItems = cart?.items ?? [];
  const customItems = customBag?.items ?? [];
  const showLineSkeleton = linesLoading && standardItems.length === 0 && customItems.length === 0;

  return (
    <AppBottomSheet
      visible={visible}
      title="My Bag"
      subtitle="Your saved standard items and custom requests are shown together."
      onClose={onClose}
      showCloseButton
      footer={
        <View style={styles.footer}>
          {hasItems ? (
            <Button
              title="Checkout"
              variant="brand"
              fullWidth
              testID="mobile-checkout-cta"
              onPress={() => {
                onClose();
                navPerf.tap('bag→checkout');
                navPerf.navigationCalled();
                drillDownPush('/checkout' as never);
              }}
            />
          ) : null}
          <View style={styles.footerRow}>
            <Button
              title="Refresh"
              variant="secondary"
              style={styles.footerRowButton}
              onPress={() => {
                void refreshGlobalBagCount({ forceRefresh: true });
                void loadLines();
              }}
            />
            <Button
              title={hasItems ? 'Done' : 'Close'}
              variant={hasItems ? 'outline' : 'primary'}
              style={styles.footerRowButton}
              onPress={onClose}
            />
          </View>
          {/*
            The payment note used to live here, under the buttons.

            A footer is the sheet's commit controls and nothing else: it is the
            one part of a sheet that must never be pushed off the bottom edge,
            so every line of prose added to it is height competing with the
            Checkout button for the same clearance — and at large system text
            sizes that note ran to four lines. It reads better next to the
            total anyway, which is where the shopper is looking when they think
            about paying.
          */}
        </View>
      }
    >
      <View style={styles.group}>
        {showLineSkeleton ? (
          <AppText variant="body" tone="muted">Loading your bag…</AppText>
        ) : null}

        {standardItems.length > 0 ? (
          <View style={styles.section}>
            <AppText variant="bodyBold">Standard items · {loading ? '…' : count.standardQuantity}</AppText>
            <View style={styles.sectionList}>
              {standardItems.map((item) => {
                const metaParts = [`Qty ${item.quantity}`];
                if (item.selectedSize) metaParts.push(`Size ${item.selectedSize}`);
                if (item.selectedColor) metaParts.push(item.selectedColor);
                return (
                  <BagLineRow
                    key={item.id}
                    thumbnail={item.thumbnail}
                    title={item.name ?? 'Store item'}
                    brandName={item.brandName}
                    meta={metaParts.join(' · ')}
                    price={formatMarketPrice(item.itemTotal ?? item.unitPrice, cart?.currency)}
                    breakdown={
                      <PriceEstimateText amount={item.itemTotal ?? item.unitPrice} currency={cart?.currency} />
                    }
                  />
                );
              })}
            </View>
          </View>
        ) : null}

        {customItems.length > 0 ? (
          <View style={styles.section}>
            <AppText variant="bodyBold">Custom requests · {loading ? '…' : count.customLineCount}</AppText>
            {relockError ? (
              <AppText variant="caption" tone="secondary">⚠️ {relockError}</AppText>
            ) : null}
            <View style={styles.sectionList}>
              {customItems.map((item) => {
                const metaParts = ['Qty 1'];
                if (item.measurementCount > 0) {
                  metaParts.push(`${item.measurementCount} measurement${item.measurementCount === 1 ? '' : 's'}`);
                }
                if (item.rushSelected) metaParts.push('Rush');
                const showRelock = item.isPriceLockExpired && item.canRelockPrice;
                return (
                  <BagLineRow
                    key={item.sessionId}
                    thumbnail={item.sourcePrimaryMediaUrl}
                    title={item.sourceTitle ?? 'Custom request'}
                    brandName={item.sourceBrandName}
                    meta="Qty 1"
                    detailLabel="View details"
                    warning={
                      item.isPriceLockExpired
                        ? showRelock
                          ? '⏳ Price lock expired.'
                          : '⏳ Price lock expired — reopen this request to relock pricing.'
                        : null
                    }
                    price={formatMarketPrice(item.grandTotal, item.currency)}
                    breakdown={<><AppText variant="caption" tone="muted">{metaParts.join(' · ')}</AppText>{item.priceSummary ? <CustomOrderPriceBreakdown summary={item.priceSummary} currency={item.currency} /> : null}</>}
                    action={
                      showRelock ? (
                        <Button
                          title={relockingSessionId === item.sessionId ? 'Relocking…' : '🔒 Relock price'}
                          size="xs"
                          variant="secondary"
                          loading={relockingSessionId === item.sessionId}
                          disabled={relockingSessionId !== null}
                          onPress={() => void handleRelock(item.sessionId)}
                        />
                      ) : null
                    }
                  />
                );
              })}
            </View>
          </View>
        ) : null}

        {hasItems ? (
          <View style={styles.totalBlock}>
            <View style={[styles.totalRow, { borderColor: theme.colors.border }]}>
              <AppText variant="bodyBold">Total bag count</AppText>
              <AppText variant="bodyBold">{loading ? '…' : String(count.combinedCount)}</AppText>
            </View>
            <CurrencyChargeNote />
            <AppText variant="caption" tone="muted">
              Payment opens through the secure provider and is verified by ARU before orders update.
            </AppText>
          </View>
        ) : (
          <AppText variant="caption" tone="muted">
            Your bag is empty. Add a product or custom design request to save it for checkout.
          </AppText>
        )}

        <Button
          title="View all orders"
          variant="outline"
          onPress={() => {
            onClose();
            drillDownPush('/orders' as never);
          }}
        />
      </View>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: tokens.spacing.lg,
  },
  section: {
    gap: tokens.spacing.sm,
  },
  sectionList: {
    gap: tokens.spacing.sm,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    padding: tokens.spacing.sm,
  },
  lineThumb: {
    width: 52,
    height: 52,
    borderRadius: tokens.radius.md,
    overflow: 'hidden',
  },
  lineThumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineCopy: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spacing.xs,
  },
  lineAction: {
    alignSelf: 'flex-start',
    marginTop: tokens.spacing.xs,
  },
  totalBlock: {
    gap: tokens.spacing.sm,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 2,
    paddingTop: tokens.spacing.md,
  },
  footer: {
    gap: tokens.spacing.sm,
  },
  footerRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  footerRowButton: {
    flex: 1,
  },
});
