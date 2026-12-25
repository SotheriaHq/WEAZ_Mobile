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
import { BagItButton } from '@/components/commerce/BagItButton';
import { useAruMicroBounce } from '@/src/icons/useAruMicroBounce';
import { useResolvedImageUri } from '@/src/hooks/useResolvedImageUri';
import { tokens } from '@/src/styles/tokens';
import { clipAccessibilityLabel } from '@/src/constants/clipping';
import { useTheme } from '@/src/theme/ThemeProvider';
import { productMediaDimensions, resolveProductCardMediaHeight, type MediaDimensions } from './productCardMedia';
import { MuseLoader } from '@/components/ui/MuseLoader';

/**
 * Fallback frame: width × 1.58 unless a caller supplies height. Market cards
 * with source dimensions use their actual aspect; the copy strip stays below.
 */
export const PRODUCT_TILE_MEDIA_RATIO = 1.58;

/**
 * Height of the compact copy strip under the photo: one title line, then the
 * price row with the compact Bag It. Placeholders use it so a loading card is
 * the same size as the card that replaces it.
 */
export const PRODUCT_CARD_BODY_HEIGHT =
  tokens.spacing.xs +
  tokens.typography.smallBold.lineHeight +
  tokens.spacing.xs +
  tokens.button.xs.height +
  tokens.spacing.sm;

type UnifiedProductCardProps = {
  width: number;
  /** Fallback photo height. Defaults to width × 1.58. */
  height?: number;
  title: string;
  brandName?: string | null;
  priceLabel?: string | null;
  formerPriceLabel?: string | null;
  /**
   * Custom-order item — shown as a scissors mark, not the words "Custom quote".
   *
   * Passed explicitly rather than sniffed out of `priceLabel`, because the
   * label is display copy and can change; whether an item takes custom orders
   * is a fact about the item.
   */
  customOrder?: boolean;
  mediaSrc?: string | null;
  mediaFileId?: string | null;
  adaptiveMedia?: boolean;
  sourceWidth?: number | null;
  sourceHeight?: number | null;
  typeLabel?: string | null;
  unavailable?: boolean;
  favorite?: boolean;
  favoriteBusy?: boolean;
  favoriteAccessibilityLabel?: string;
  /**
   * `BAG_IT_LABEL` renders the shared Bag It button; any other label renders a
   * plain button with that word. With no label the card offers "View", so every
   * card in a row has the same action row and the same height.
   */
  actionLabel?: string;
  actionBusy?: boolean;
  actionDisabled?: boolean;
  /** Bag state shown on the Bag It mark (bagged before, in the bag now…). */
  bagStatus?: BagPulseStatus;
  bagMode?: 'standard' | 'custom';
  topRightSlot?: React.ReactNode;
  metaLabel?: string | null;
  newDropItemId?: string;
  newDropCreatedAt?: string | null;
  analyticsSourceScreen?: string;
  feedPosition?: number;
  allowSignedFallback?: boolean;
  /** Stable image cache identity (`fileId:variant`); optional, URL caching otherwise. */
  imageCacheKey?: string | null;
  /**
   * Let the title wrap onto as many lines as it needs instead of one line.
   * Title wrapping only grows the copy strip, never the image.
   */
  wrapTitle?: boolean;
  /**
   * The picture's address is being renewed (a saved card whose signed
   * address expired): show the loading frame and request nothing until the
   * caller has a current address.
   */
  mediaPending?: boolean;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
  /** Phase 5: fired on press-in to warm the destination before navigation. */
  onPressIn?: () => void;
  onFavoritePress?: () => void;
  onActionPress?: () => void;
};

const IMAGE_FALLBACK_ICON = String.fromCodePoint(0x1f5bc, 0xfe0f);
/**
 * The one product card in the app.
 *
 * Laid out like a video feed card and like Studio's store grid: the photograph
 * owns the top of the card edge to edge, and everything you read sits under
 * it on the card surface. The image used to carry the title, price and bag on
 * a blurred, darkened panel across its lower fifth, with a scrim above it —
 * every product was shown through a grey wash. Moving the copy off the photo
 * keeps the photograph at full colour.
 */
export const UnifiedProductCard = memo(function UnifiedProductCard({
  width,
  height,
  title,
  priceLabel,
  formerPriceLabel,
  customOrder = false,
  mediaSrc,
  mediaFileId,
  adaptiveMedia = false,
  sourceWidth,
  sourceHeight,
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
  wrapTitle = true,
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
  // Same rule as CollectionCard: a source that is still resolving or decoding
  // shows a skeleton; "Image unavailable" is only for no source or a real error.
  // Paint/failure are keyed by URI, so a recycled cell that receives a new
  // product never shows the previous product's loaded or failed state.
  const hasMediaSource = Boolean(mediaSrc || mediaFileId) || mediaPending;
  const [paintedUri, setPaintedUri] = useState<string | null>(null);
  const [decodedSize, setDecodedSize] = useState<{uri:string; dimensions:MediaDimensions} | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const mediaFailed = Boolean(resolvedUri) && failedUri === resolvedUri;
  const mediaPainted = Boolean(resolvedUri) && paintedUri === resolvedUri;
  const showMediaSkeleton = hasMediaSource && !mediaFailed && !mediaPainted;
  const baseMediaHeight = height ?? Math.round(width * PRODUCT_TILE_MEDIA_RATIO);
  const sourceDimensions = productMediaDimensions(sourceWidth, sourceHeight);
  const actualDimensions = decodedSize && decodedSize.uri === resolvedUri ? decodedSize.dimensions : sourceDimensions;
  const mediaHeight = adaptiveMedia ? resolveProductCardMediaHeight(width, baseMediaHeight, actualDimensions) : baseMediaHeight;
  const canPressAction = Boolean(onActionPress) && !actionBusy && !actionDisabled && !unavailable;
  const displayPrice = priceLabel?.trim() || 'Price on request';
  const isBagAction = actionLabel === BAG_IT_LABEL;

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      style={({ pressed }) => [
        styles.card,
        { width, backgroundColor: theme.colors.surface },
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
            resizeMode="contain"
            containerStyle={StyleSheet.absoluteFill}
            imageStyle={StyleSheet.absoluteFill}
            fadeDuration={0}
            cacheKey={imageCacheKey}
            onLoad={(dimensions) => {
              setPaintedUri(resolvedUri);
              const next = productMediaDimensions(dimensions?.width, dimensions?.height);
              if (adaptiveMedia && next && (!sourceDimensions || Math.abs(next.width/next.height - sourceDimensions.width/sourceDimensions.height) > 0.02)) {
                setDecodedSize(previous => previous?.uri === resolvedUri && previous.dimensions.width === next.width && previous.dimensions.height === next.height ? previous : {uri:resolvedUri,dimensions:next});
              }
            }}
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

        {/* Custom corner content can still request its legibility scrim. */}
        {topRightSlot ? (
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
              { backgroundColor: 'transparent', borderWidth: 0 },
              pressed && styles.inlinePressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{selected: favorite, disabled: favoriteBusy}}
            accessibilityLabel={favoriteAccessibilityLabel ?? clipAccessibilityLabel(favorite)}
          >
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
            <AppText variant="moneySmall" tone="itemPrice">
              {displayPrice}
            </AppText>
            {priceLabel && formerPriceLabel ? (
              <AppText variant="caption" tone="secondary" style={{ textDecorationLine: 'line-through' }}>
                {formerPriceLabel}
              </AppText>
            ) : null}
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
    alignSelf:'flex-start',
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
    // Fixed, like Bag It's pill: a min-height-only Button grows with an
    // unbounded parent (the Catalogue pager loop, BagItButton.tsx).
    height: tokens.button.xs.height,
    borderWidth: 0,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.sm,
  },
  titleBlock: {
    // Two lines of `smallBold` (lineHeight 19).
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
