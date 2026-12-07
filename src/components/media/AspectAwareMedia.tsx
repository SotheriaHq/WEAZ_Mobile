import { useResolvedImageAsset } from '@/src/hooks/useResolvedImageUri';
import { getMediaUrlIdentity, isRenewableMediaUrl } from '@/src/utils/mediaUrlPolicy';
import { getMediaSessionEpoch } from '@/src/utils/mediaUrlSession';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type ImageStyle,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';

import {
  resolveMediaStrategy,
  type AspectAwareMediaStrategy,
} from './aspectAwareMediaStrategy';
import { tokens } from '@/src/styles/tokens';

type AspectAwareMediaSource =
  | string
  | { uri?: string | null; cacheKey?: string | null }
  | null
  | undefined;

export type AspectAwareMediaProps = {
  source: AspectAwareMediaSource;
  imageWidth?: number | null;
  imageHeight?: number | null;
  imageAspectRatio?: number | null;
  blurhash?: string | null;
  placeholderSource?: AspectAwareMediaSource;
  dominantColor?: string | null;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  strategyOverride?: AspectAwareMediaStrategy | null;
  allowCrop?: boolean;
  priority?: 'low' | 'normal' | 'high';
  cachePolicy?: 'none' | 'disk' | 'memory' | 'memory-disk';
  transition?: number;
  recyclingKey?: string;
  accessibilityLabel?: string;
  diagnosticsLabel?: string;
  onLoad?: (event: any) => void;
  onError?: (event: any) => void;
  onPress?: () => void;
  testID?: string;
};


type MeasuredSize = {
  width: number;
  height: number;
};

const SOLID_DARK_SURFACE = tokens.themes.dark.colors.surface;
const LAYOUT_NOISE_EPSILON_DP = 0.5;
const BACKDROP_WASH_STRONG = tokens.scrim(0.1);
const BACKDROP_WASH_SOFT = tokens.scrim(0.12);
const BACKDROP_BLUR_STRONG = 16;
const BACKDROP_BLUR_SOFT = 10;

const isPositiveFinite = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const normalizeSource = (source: AspectAwareMediaSource): { uri: string; cacheKey?: string } | null => {
  if (typeof source === 'string') {
    const uri = source.trim();
    return uri ? { uri } : null;
  }

  const uri = source?.uri?.trim();
  const cacheKey = source?.cacheKey?.trim();
  return uri ? { uri, ...(cacheKey ? { cacheKey } : {}) } : null;
};

const getLoadedSize = (event: any): MeasuredSize | null => {
  const width = event?.source?.width;
  const height = event?.source?.height;
  if (isPositiveFinite(width) && isPositiveFinite(height)) {
    return { width, height };
  }
  return null;
};

export function AspectAwareMedia({
  source,
  imageWidth,
  imageHeight,
  imageAspectRatio,
  blurhash,
  placeholderSource,
  dominantColor,
  style,
  imageStyle,
  strategyOverride,
  allowCrop = true,
  priority = 'normal',
  cachePolicy = 'memory-disk',
  transition = 160,
  recyclingKey,
  accessibilityLabel,
  diagnosticsLabel,
  onLoad,
  onError,
  onPress,
  testID,
}: AspectAwareMediaProps) {
  const [containerSize, setContainerSize] = useState<MeasuredSize | null>(null);
  const [loadedSize, setLoadedSize] = useState<MeasuredSize | null>(null);
  const [hasRevealed, setHasRevealed] = useState(false);
  const warnedInvalidDimensionsRef = useRef(false);
  const lockedStrategyRef = useRef<{ identity: string; strategy: AspectAwareMediaStrategy } | null>(null);
  const lastLoggedStrategyRef = useRef<string | null>(null);
  const rawImageSource = useMemo(() => normalizeSource(source), [source]);
  const resolvedImage = useResolvedImageAsset({ src: rawImageSource?.uri });
  const imageSource = useMemo(() => resolvedImage.uri ? { ...rawImageSource, uri: resolvedImage.uri } : null, [rawImageSource, resolvedImage.uri]);
  const retry = useRef({ identity: '', used: false });
  const mediaIdentity = rawImageSource?.uri ? getMediaUrlIdentity(rawImageSource.uri) : '';
  const mounted = useRef(true);
  const active = useRef({ source: rawImageSource?.uri, epoch: getMediaSessionEpoch() });
  active.current = { source: rawImageSource?.uri, epoch: getMediaSessionEpoch() };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (retry.current.identity !== mediaIdentity) retry.current = { identity: mediaIdentity, used: false };
  const handleImageError = useCallback((event: any) => {
    if (isRenewableMediaUrl(imageSource?.uri) && !retry.current.used) {
      retry.current.used = true;
      const epoch = getMediaSessionEpoch();
      const source = rawImageSource?.uri;
      void resolvedImage.refreshUri().then((next) => {
        if (!mounted.current || active.current.source !== source || active.current.epoch !== epoch || epoch !== getMediaSessionEpoch()) return;
        if (!next || next === imageSource?.uri) onError?.(event);
      });
      return;
    }
    onError?.(event);
  }, [imageSource?.uri, onError, rawImageSource?.uri, resolvedImage.refreshUri]);
  const normalizedPlaceholderSource = useMemo(
    () => normalizeSource(placeholderSource),
    [placeholderSource],
  );
  const sourceIdentity = recyclingKey ?? mediaIdentity;
  const containerBackground = dominantColor || SOLID_DARK_SURFACE;
  const resolvedImageWidth = imageWidth ?? loadedSize?.width ?? null;
  const resolvedImageHeight = imageHeight ?? loadedSize?.height ?? null;
  const resolvedAspectRatio =
    imageAspectRatio ??
    (isPositiveFinite(resolvedImageWidth) && isPositiveFinite(resolvedImageHeight)
      ? resolvedImageWidth / resolvedImageHeight
      : null);

  const resolvedStrategy = resolveMediaStrategy({
    containerWidth: containerSize?.width ?? 0,
    containerHeight: containerSize?.height ?? 0,
    imageWidth: resolvedImageWidth,
    imageHeight: resolvedImageHeight,
    imageAspectRatio: resolvedAspectRatio,
    override: strategyOverride,
    allowCrop,
  });

  const canLockStrategy = resolvedAspectRatio != null;

  let strategy = resolvedStrategy;
  if (canLockStrategy) {
    const locked = lockedStrategyRef.current;
    if (!locked || locked.identity !== sourceIdentity) {
      lockedStrategyRef.current = { identity: sourceIdentity, strategy: resolvedStrategy };
      strategy = resolvedStrategy;
    } else {
      strategy = locked.strategy;
    }
  } else if (lockedStrategyRef.current?.identity !== sourceIdentity) {
    lockedStrategyRef.current = null;
  }

  const effectiveTransition = hasRevealed ? 0 : transition;

  useEffect(() => {
    if (!__DEV__ || warnedInvalidDimensionsRef.current) return;

    const hasInvalidImageDimensions =
      (imageWidth != null && !isPositiveFinite(imageWidth)) ||
      (imageHeight != null && !isPositiveFinite(imageHeight)) ||
      (imageAspectRatio != null && !isPositiveFinite(imageAspectRatio));

    if (hasInvalidImageDimensions) {
      warnedInvalidDimensionsRef.current = true;
      console.warn('[AspectAwareMedia] Ignoring invalid image dimensions.');
    }
  }, [imageAspectRatio, imageHeight, imageWidth]);

  useEffect(() => {
    if (!__DEV__) return;
    const viewportAspect =
      containerSize && containerSize.height > 0 ? containerSize.width / containerSize.height : null;
    const usesBackdrop =
      strategy === 'contain-blur' || strategy === 'letter-blur' || strategy === 'letter-soft';
    const signature = [
      diagnosticsLabel ?? 'AspectAwareMedia',
      sourceIdentity,
      strategy,
      resolvedImageWidth ?? 'x',
      resolvedImageHeight ?? 'x',
      containerSize?.width != null ? Math.round(containerSize.width) : 'x',
      containerSize?.height != null ? Math.round(containerSize.height) : 'x',
    ].join('|');
    if (lastLoggedStrategyRef.current === signature) return;
    lastLoggedStrategyRef.current = signature;
    console.debug('[AspectAwareMedia] strategy', {
      source: diagnosticsLabel ?? 'AspectAwareMedia',
      mediaWidth: resolvedImageWidth,
      mediaHeight: resolvedImageHeight,
      mediaAspect: resolvedAspectRatio,
      viewportWidth: containerSize?.width ?? null,
      viewportHeight: containerSize?.height ?? null,
      viewportAspect,
      strategy,
      foregroundContentFit: strategy === 'edge' ? 'cover' : 'contain',
      backdropMode: usesBackdrop ? (strategy === 'letter-soft' ? 'soft-blur' : 'blur') : 'matte',
      blurAmount: usesBackdrop ? (strategy === 'letter-soft' ? BACKDROP_BLUR_SOFT : BACKDROP_BLUR_STRONG) : 0,
      dimensionsInferredPostLoad: imageAspectRatio == null && imageWidth == null && loadedSize != null,
      locked: canLockStrategy,
    });
  }, [
    canLockStrategy,
    containerSize,
    diagnosticsLabel,
    imageAspectRatio,
    imageWidth,
    loadedSize,
    resolvedAspectRatio,
    resolvedImageHeight,
    resolvedImageWidth,
    sourceIdentity,
    strategy,
  ]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (!isPositiveFinite(width) || !isPositiveFinite(height)) return;

    setContainerSize((current) => {
      if (
        current &&
        Math.abs(current.width - width) < LAYOUT_NOISE_EPSILON_DP &&
        Math.abs(current.height - height) < LAYOUT_NOISE_EPSILON_DP
      ) {
        return current;
      }
      return { width, height };
    });
  }, []);

  const handleLoad = useCallback(
    (event: any) => {
      const nextSize = getLoadedSize(event);
      if (nextSize) {
        setLoadedSize((current) => {
          if (
            isPositiveFinite(imageWidth) &&
            isPositiveFinite(imageHeight)
          ) {
            return current;
          }
          if (
            current &&
            current.width === nextSize.width &&
            current.height === nextSize.height
          ) {
            return current;
          }
          return nextSize;
        });
      }
      setHasRevealed(true);
      onLoad?.(event);
    },
    [imageHeight, imageWidth, onLoad],
  );

  const previousSourceIdentityRef = useRef(sourceIdentity);
  useEffect(() => {
    if (previousSourceIdentityRef.current === sourceIdentity) return;
    previousSourceIdentityRef.current = sourceIdentity;
    setHasRevealed(false);
  }, [sourceIdentity]);

  const placeholder = blurhash ? { blurhash } : normalizedPlaceholderSource ?? undefined;
  const foreground = imageSource ? (
    <ExpoImage
      source={imageSource}
      placeholder={placeholder}
      style={[styles.foregroundImage, imageStyle]}
      contentFit={strategy === 'edge' ? 'cover' : 'contain'}
      placeholderContentFit={strategy === 'edge' ? 'cover' : 'contain'}
      cachePolicy={cachePolicy}
      transition={effectiveTransition}
      priority={priority}
      recyclingKey={recyclingKey}
      accessibilityLabel={accessibilityLabel}
      onLoad={handleLoad}
      onError={handleImageError}
    />
  ) : null;

  const blurredBackdrop =
    imageSource && (strategy === 'contain-blur' || strategy === 'letter-blur' || strategy === 'letter-soft') ? (
      <>
        <ExpoImage
          source={imageSource}
          placeholder={placeholder}
          style={[styles.backdropImage, strategy === 'letter-soft' ? styles.backdropSoft : styles.backdropStrong]}
          contentFit="cover"
          placeholderContentFit="cover"
          cachePolicy={cachePolicy}
          transition={transition}
          priority={priority}
          recyclingKey={recyclingKey ? `${recyclingKey}:backdrop` : undefined}
          blurRadius={strategy === 'letter-soft' ? BACKDROP_BLUR_SOFT : BACKDROP_BLUR_STRONG}
        />
        <View style={[styles.backdropWash, strategy === 'letter-soft' ? styles.backdropWashSoft : null]} />
      </>
    ) : null;

  const mediaElement = (
    <View
      onLayout={handleLayout}
      style={[
        styles.root,
        { backgroundColor: containerBackground },
        style,
      ]}
      testID={onPress ? undefined : testID}
    >
      {blurredBackdrop}
      {foreground}
    </View>
  );

  if (!onPress) return mediaElement;

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
    >
      {mediaElement}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    overflow: 'hidden',
  },
  foregroundImage: {
    ...StyleSheet.absoluteFill,
  },
  backdropImage: {
    ...StyleSheet.absoluteFill,
    transform: [{ scale: 1.15 }],
  },
  backdropStrong: {
    opacity: 0.55,
  },
  backdropSoft: {
    opacity: 0.32,
    transform: [{ scale: 1.08 }],
  },
  backdropWash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: BACKDROP_WASH_STRONG,
  },
  backdropWashSoft: {
    backgroundColor: BACKDROP_WASH_SOFT,
  },
});
