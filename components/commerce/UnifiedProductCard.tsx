import React, { memo, useState } from 'react';
import { BAG_IT_LABEL } from '@/src/constants/bagging';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { BagPulseStatus } from '@/components/ui/BagPulseIcon';
import { MediaScrim } from '@/components/ui/MediaScrim';
import { NewDropBadge } from '@/components/ui/NewDropBadge';
import { Skeleton } from '@/components/ui/Skeleton';
import { StableImage } from '@/components/ui/StableImage';
import { WiezLiquidGlass } from '@/components/ui/WiezLiquidGlass';
import { BagItButton } from '@/components/commerce/BagItButton';
import { useAruMicroBounce } from '@/src/icons/useAruMicroBounce';
import { useResolvedImageUri } from '@/src/hooks/useResolvedImageUri';
import { tokens } from '@/src/styles/tokens';
import { clipAccessibilityLabel } from '@/src/constants/clipping';
import { useTheme } from '@/src/theme/ThemeProvider';
import { MuseLoader } from '@/components/ui/MuseLoader';

export const PRODUCT_TILE_MEDIA_RATIO = 1.58;

export const PRODUCT_CARD_BODY_HEIGHT =
  tokens.spacing.xs +
  tokens.typography.smallBold.lineHeight +
  tokens.spacing.xs +
  tokens.button.xs.height +
  tokens.spacing.sm;

type UnifiedProductCardProps = {
  width: number;
  height?: number;
  title: string;
  brandName?: string | null;
  priceLabel?: string | null;
  customOrder?: boolean;
  mediaSrc?: string | null;
  mediaFileId?: string | null;
  typeLabel?: string | null;
  unavailable?: boolean;
  favorite?: boolean;
  favoriteBusy?: boolean;
  favoriteAccessibilityLabel?: string;
  actionLabel?: string;
  actionBusy?: boolean;
  actionDisabled?: boolean;
  bagStatus?: BagPulseStatus;
  bagMode?: 'standard' | 'custom';
  topRightSlot?: React.ReactNode;
  metaLabel?: string | null;
  newDropItemId?: string;
  newDropCreatedAt?: string | null;
  analyticsSourceScreen?: string;
  feedPosition?: number;
  allowSignedFallback?: boolean;
  imageCacheKey?: string | null;
  wrapTitle?: boolean;
  mediaPending?: boolean;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
  onPressIn?: () => void;
  onFavoritePress?: () => void;
  onActionPress?: () => void;
};

const IMAGE_FALLBACK_ICON = String.fromCodePoint(0x1f5bc, 0xfe0f);
const FAVORITE_GLASS_SIZE = { width: 38, height: 38 } as const;

export const UnifiedProductCard = memo(function UnifiedProductCard({
  width,
  height,
  title,
  priceLabel,
  customOrder = false,
  mediaSrc,
  mediaFileId,
  unavailable = false,
  favorite = false,
  favoriteBusy = false,
  favoriteAccessibilityLabel,
  actionLabel,
  actionBusy = false,
  actionDisabled = false,
  bagStatus,
  bagMode = 'standard',
  topRightSlot,
  newDropItemId,
  newDropCreatedAt,
  analyticsSourceScreen = 'market',
  feedPosition,
  allowSignedFallback = true,
  imageCacheKey,
  wrapTitle = false,
  mediaPending = false,
  style,
  onPress,
  onPressIn,
  onFavoritePress,
  onActionPress,
}: UnifiedProductCardProps) {
  const { theme } = useTheme();
  const clipBounce = useAruMicroBounce();
  const resolvedUri = useResolvedImageUri({
    src: mediaSrc,
    fileId: mediaFileId,
    enabled: Boolean(mediaSrc || mediaFileId) && !mediaPending,
    allowSignedFallback,
  });
  const hasMediaSource = Boolean(mediaSrc || mediaFileId) || mediaPending;
  const [paintedUri, setPaintedUri] = useState<string | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const mediaFailed = Boolean(resolvedUri) && failedUri === resolvedUri;
  const mediaPainted = Boolean(resolvedUri) && paintedUri === resolvedUri;
  const showMediaSkeleton = hasMediaSource && !mediaFailed && !mediaPainted;
  const mediaHeight = height ?? Math.round(width * PRODUCT_TILE_MEDIA_RATIO);
  const canPressAction = Boolean(onActionPress) && !actionBusy && !actionDisabled && !unavailable;
  const displayPrice = priceLabel?.trim() || 'Price on request';
  const isBagAction = actionLabel === BAG_IT_LABEL;

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      style={({ pressed }) => [
        styles.card,
        { width, backgroundColor: theme.colors.surfaceAlt },
        pressed && styles.cardPressed,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Open ${title}`}
    >
      <View style={[styles.media, { height: mediaHeight, backgroundColor: theme.colors.surface }]}>
        {showMediaSkeleton ? (
          <Skeleton width="100%" height="100%" borderRadius={0} style={StyleSheet.absoluteFill} />
        ) : null}
        {resolvedUri && !mediaFailed && !mediaPending ? (
          <StableImage
            uri={resolvedUri}
            resizeMode="cover"
            containerStyle={StyleSheet.absoluteFill}
            imageStyle={StyleSheet.absoluteFill}
            fadeDuration={0}
            cacheKey={imageCacheKey}
            onLoad={() => setPaintedUri(resolvedUri)}
            onError={() => setFailedUri(resolvedUri)}
          />
        ) : showMediaSkeleton ? null : (
          <LinearGradient
            colors={[theme.colors.surfaceAlt, theme.colors.surface, theme.colors.surfaceAlt]}
            style={styles.fallback}
          >
            <AppText variant="title" tone="muted">
              {IMAGE_FALLBACK_ICON}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              Image unavailable
            </AppText>
          </LinearGradient>
        )}

        {/* The top band only, and lightly: it protects the New Drop badge and
            the clip control. The rest of the photograph is untouched. */}
        {newDropItemId || topRightSlot || onFavoritePress ? (
          <MediaScrim edges={['top']} reach={0.22} strength="light" />
        ) : null}

        {newDropItemId ? (
          <NewDropBadge
            itemId={newDropItemId}
            createdAt={newDropCreatedAt}
            sourceScreen={analyticsSourceScreen}
            feedPosition={feedPosition}
            style={styles.newDropBadge}
          />
        ) : null}

        {topRightSlot ? (
          <View style={styles.topRightSlot}>{topRightSlot}</View>
        ) : onFavoritePress ? (
          <Pressable
            onPress={(event) => {
              event.stopPropagation();
              clipBounce.triggerBounce();
              onFavoritePress();
            }}
            disabled={favoriteBusy}
            hitSlop={tokens.spacing.sm}
            style={({ pressed }) => [
              styles.favoriteButton,
              favorite
                ? { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }
                : { backgroundColor: 'transparent', borderWidth: 0 },
              pressed && styles.inlinePressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={favoriteAccessibilityLabel ?? clipAccessibilityLabel(favorite)}
          >
            {!favorite ? (
              <WiezLiquidGlass
                mode="lightweight"
                intensity="prominent"
                tintMode="dark"
                tintAlpha={tokens.liquidGlass.fallbackTint.mediaPill}
                borderRadius={tokens.radius.md}
                initialSize={FAVORITE_GLASS_SIZE}
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
              />
            ) : null}
            {favoriteBusy ? (
              <MuseLoader size={20} />
            ) : (
              <Animated.View style={clipBounce.animatedStyle}>
                <AruIcon name="clip" size={18} active={favorite} theme="dark" />
              </Animated.View>
            )}
          </Pressable>
        ) : null}
      </View>

      {/* The copy strip, attached under the photograph: the title, then the
          price with the compact Bag It at the end of the same row. */}
      <View style={styles.body}>
        <AppText variant="smallBold" numberOfLines={wrapTitle ? undefined : 1}>
          {title}
        </AppText>
        <View style={styles.priceRow}>
          <View style={styles.priceText}>
            <AppText variant="moneySmall" tone="primary" numberOfLines={1}>
              {displayPrice}
            </AppText>
          </View>
          {customOrder ? (
            <AruIcon name="custom-made" size={16} active label="Custom order available" />
          ) : null}
          {isBagAction ? (
            <BagItButton
              onPress={canPressAction ? onActionPress : undefined}
              busy={actionBusy}
              disabled={!canPressAction && !actionBusy}
              status={bagStatus}
              mode={bagMode}
              accessibilityLabel={actionLabel}
            />
          ) : actionLabel ? (
            <Button
              title={actionLabel}
              size="xs"
              variant="ghost"
              disabled={!canPressAction}
              loading={actionBusy}
              onPress={onActionPress}
              accessibilityLabel={actionLabel}
              style={[styles.compactAction, { backgroundColor: theme.colors.primarySoft }]}
            />
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
    shadowColor: tokens.primitives.neutral[1000],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  cardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
  media: {
    width: '100%',
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
  },
  fallback: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.xs,
  },
  newDropBadge: {
    position: 'absolute',
    left: tokens.spacing.sm,
    top: tokens.spacing.sm,
  },
  topRightSlot: {
    position: 'absolute',
    right: tokens.spacing.sm,
    top: tokens.spacing.sm,
  },
  favoriteButton: {
    position: 'absolute',
    right: tokens.spacing.sm,
    top: tokens.spacing.sm,
    width: 38,
    height: 38,
    borderRadius: tokens.radius.md,
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: tokens.spacing.sm,
    paddingTop: tokens.spacing.xs,
    paddingBottom: tokens.spacing.sm,
    gap: tokens.spacing.xs,
  },
  compactAction: {
    alignSelf: 'flex-end',
    minWidth: 0,
    height: tokens.button.xs.height,
    borderWidth: 0,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.sm,
  },
  titleBlock: {
    minHeight: tokens.typography.smallBold.lineHeight * 2,
    minWidth: 0,
  },
  priceRow: {
    minHeight: tokens.button.xs.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  priceText: {
    flex: 1,
    minWidth: 0,
  },
  actionRow: {
    paddingTop: tokens.spacing.xs,
  },
  inlinePressed: {
    opacity: 0.82,
    transform: [{ scale: 0.96 }],
  },
});

export default UnifiedProductCard;
