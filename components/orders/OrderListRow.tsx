import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  OrderScheduleBadge,
  formatOrderCountdown as formatScheduleCountdown,
} from '@/components/orders/OrderScheduleBadge';
import { AppText } from '@/components/ui/AppText';
import { StableImage } from '@/components/ui/StableImage';
import { OrderQueueBadge } from './OrderQueueBadge';
import type { BuyerOrderSummary } from '@/src/api/BuyerOrdersApi';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { formatMoney } from '@/src/utils/money';

export type OrderStatusTone = 'success' | 'danger' | 'warning' | 'neutral';

export function getOrderStatusTone(status: string): OrderStatusTone {
  const upper = status.toUpperCase();
  if (upper.includes('COMPLET') || upper.includes('DELIVERED')) return 'success';
  if (
    upper.includes('DISPUT') ||
    upper.includes('CANCEL') ||
    upper.includes('REJECT') ||
    upper.includes('REFUND')
  ) {
    return 'danger';
  }
  if (
    upper.includes('PENDING') ||
    upper.includes('PROCESS') ||
    upper.includes('TRANSIT') ||
    upper.includes('READY')
  ) {
    return 'warning';
  }
  return 'neutral';
}

export function humanizeOrderStatus(status: string): string {
  const cleaned = status.replace(/_/g, ' ').trim().toLowerCase();
  if (!cleaned) return 'Unknown';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function orderCountLabel(order: BuyerOrderSummary): string | null {
  const count = order.itemCount;
  if (!Number.isFinite(count) || count <= 0) return null;
  if (order.kind === 'CUSTOM') {
    return `${count} measurement${count === 1 ? '' : 's'}`;
  }
  return `${count} item${count === 1 ? '' : 's'}`;
}

export function formatOrderCountdown(
  schedule: BuyerOrderSummary['schedule'],
): ReturnType<typeof formatScheduleCountdown> {
  return formatScheduleCountdown(schedule);
}

export function formatOrderDate(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '';
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const OrderListRow = memo(function OrderListRow({
  order,
  onPress,
  onPressIn,
  last = false,
  variant = 'rule',
}: {
  order: BuyerOrderSummary;
  onPress: () => void;
  onPressIn?: () => void;
  last?: boolean;
  variant?: 'rule' | 'card';
}) {
  const { theme } = useTheme();
  const isCard = variant === 'card';
  const statusTone = getOrderStatusTone(order.status);
  const dotColor =
    statusTone === 'success'
      ? theme.colors.success
      : statusTone === 'danger'
        ? theme.colors.danger
        : statusTone === 'warning'
          ? theme.colors.warning
          : theme.colors.textMuted;
  const textTone = statusTone === 'neutral' ? 'muted' : statusTone;
  const countLabel = orderCountLabel(order);
  const countdown = formatOrderCountdown(order.schedule);

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      accessibilityRole="button"
      accessibilityLabel={`Open ${order.title}, ${humanizeOrderStatus(order.status)}${countdown ? `, ${countdown.label}` : ''}`}
      style={({ pressed }) => [
        styles.row,
        isCard
          ? [
              styles.cardRow,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                ...tokens.elevation.sm,
              },
            ]
          : !last
            ? {
                borderBottomColor: theme.colors.border,
                borderBottomWidth: 2,
              }
            : null,
        pressed ? { backgroundColor: theme.colors.surfaceAlt } : null,
      ]}
    >
      <View style={[styles.cover, { backgroundColor: theme.colors.surfaceAlt }]}>
        <StableImage
          uri={order.thumbnail ?? undefined}
          containerStyle={styles.coverFill}
          imageStyle={styles.coverFill}
          resizeMode="cover"
          fallback={
            <View style={[styles.coverFill, styles.coverFallback]}>
              <AppText variant="subtitle">{order.kind === 'STANDARD' ? '🧵' : '✂️'}</AppText>
            </View>
          }
        />
        {/* The kind reads off the cover, so the row needs no pill for it. */}
        <View style={[styles.kindTag, { backgroundColor: theme.colors.backdropStrong }]}>
          <AppText variant="small" tone="inverse">
            {order.kind === 'STANDARD' ? 'Standard' : 'Custom'}
          </AppText>
        </View>
      </View>

      <View style={styles.copy}>
        <AppText variant="bodyBold">
          {order.title}
        </AppText>
        <AppText variant="captionRegular" tone="muted">
          {order.brandName}
        </AppText>
        <View style={styles.statusLine}>
          <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
          <AppText variant="small" tone={textTone}>
            {humanizeOrderStatus(order.status)}
          </AppText>
          <AppText variant="small" tone="muted">
            · {formatOrderDate(order.createdAt)}
          </AppText>
        </View>
        {/*
          The countdown, on its own line under the status.

          It sits with the status rather than with the amount because it is a
          fact about the ORDER, not about the money — and because a late order
          needs the width to say so in words.
        */}
        {order.queue?.lane ? <OrderQueueBadge queue={order.queue} /> : <OrderScheduleBadge schedule={order.schedule} />}
      </View>

      <View style={styles.amount}>
        <AppText variant="money">
          {formatMoney(order.amount, order.currency)}
        </AppText>
        {countLabel ? (
          <AppText variant="small" tone="muted">
            {countLabel}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  cardRow: {
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    paddingHorizontal: tokens.spacing.md,
  },
  row: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
  },
  cover: {
    width: 52,
    height: 66,
    borderRadius: tokens.radius.sm,
    overflow: 'hidden',
  },
  coverFill: {
    width: '100%',
    height: '100%',
  },
  coverFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  kindTag: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 4,
    paddingVertical: 2,
    alignItems: 'center',
  },
  copy: {
    flex: 1,
    flexBasis: 140,
    minWidth: 0,
    gap: 2,
  },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacing.xs,
    marginTop: 2,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  amount: {
    alignItems: 'flex-end',
    flexShrink: 1,
    gap: 2,
  },
});

export default OrderListRow;
