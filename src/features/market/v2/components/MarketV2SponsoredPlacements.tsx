import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { QuickPressable } from '@/components/ui/QuickPressable';
import { getActiveApiBaseUrl } from '@/src/api/httpClient';
import { tokens } from '@/src/styles/tokens';
import { drillDownPush } from '@/src/utils/mobileNavigation';

import { readSponsoredPlacements, type SponsoredPlacement } from '../marketV2Sponsorship';

const REQUEST_TIMEOUT_MS = 5000;

export function MarketV2SponsoredPlacements({ categoryId, market }: { categoryId: string; market: string }) {
  const [items, setItems] = useState<SponsoredPlacement[]>([]);

  useEffect(() => {
    let stop = () => {};
    const refresh = () => {
      stop();
      setItems([]);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      const expiries: ReturnType<typeof setTimeout>[] = [];
      stop = () => {
        clearTimeout(timeout);
        expiries.forEach(clearTimeout);
        controller.abort();
      };
      void readSponsoredPlacements(getActiveApiBaseUrl(), market, [categoryId], controller.signal)
        .then((placements) => {
          if (controller.signal.aborted || !placements.length) return;
          const now = Date.now();
          const current = placements.filter((placement) => placement.expiresAt > now);
          setItems(current);
          for (const placement of current) {
            expiries.push(setTimeout(
              () => setItems((visible) => visible.filter((item) => item.id !== placement.id)),
              placement.expiresAt - now,
            ));
          }
        })
        .finally(() => clearTimeout(timeout));
    };
    if (AppState.currentState === 'active' || !AppState.currentState) refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
      else {
        stop();
        setItems([]);
      }
    });
    return () => {
      stop();
      subscription.remove();
    };
  }, [market, categoryId]);

  if (!items.length) return null;

  return (
    <View style={styles.placements}>
      {items.map((item) => (
        <QuickPressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`${item.label}: ${item.headline}`}
          onPress={() => drillDownPush({
            pathname: '/products/[productId]',
            params: { productId: item.productId },
          } as never)}
          style={styles.placement}
        >
          <LiquidGlassFill glassRole="brandSoft" borderRadius={tokens.radius.md} />
          <AppText variant="caption" tone="muted">{item.label}</AppText>
          <AppText variant="smallBold" numberOfLines={2}>{item.headline}</AppText>
        </QuickPressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  placements: {
    gap: tokens.spacing.sm,
  },
  placement: {
    minHeight: 44,
    borderRadius: tokens.radius.md,
    overflow: 'hidden',
    justifyContent: 'center',
    padding: tokens.spacing.sm,
  },
});
