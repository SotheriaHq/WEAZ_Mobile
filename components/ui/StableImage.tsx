import { useResolvedImageAsset } from '@/src/hooks/useResolvedImageUri';
import { getMediaUrlIdentity, isRenewableMediaUrl } from '@/src/utils/mediaUrlPolicy';
import { getApiEnvironmentKey } from '@/src/api/httpClient';
import { getMediaSessionEpoch, subscribeMediaSession } from '@/src/utils/mediaUrlSession';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import {
  type ImageResizeMode,
  type ImageStyle,
  StyleSheet,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';
import { Image as ExpoImage, type ImageContentFit } from 'expo-image';

import { AspectAwareMedia } from '@/src/components/media/AspectAwareMedia';
import type { AspectAwareMediaStrategy } from '@/src/components/media/aspectAwareMediaStrategy';

type StableImageProps = {
  uri?: string | null;
  resizeMode?: ImageResizeMode;
  containerStyle?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  fallback?: React.ReactNode;
  fadeDuration?: number;
  onError?: () => void;
  /** Fires when an image has decoded, so a caller can drop its loading skeleton. */
  onLoad?: (dimensions?: {width:number;height:number}) => void;
  aspectAware?: boolean;
  imageWidth?: number | null;
  imageHeight?: number | null;
  imageAspectRatio?: number | null;
  blurhash?: string | null;
  dominantColor?: string | null;
  strategyOverride?: AspectAwareMediaStrategy | null;
  /**
   * Stable cache identity for this picture (for example `fileId:variant`).
   * Optional: without it the image is cached by URL, as before. With it, a
   * re-signed URL for the same rendition is served from the memory cache
   * instead of being downloaded again within this actor session.
   */
  cacheKey?: string | null;
  allowSignedFallback?: boolean;
  cachePolicy?: 'memory' | 'memory-disk' | 'none';
};

function toContentFit(resizeMode: ImageResizeMode): ImageContentFit {
  if (resizeMode === 'stretch') return 'fill';
  if (resizeMode === 'center') return 'scale-down';
  if (resizeMode === 'repeat') return 'cover';
  return resizeMode;
}

export function StableImage({
  uri: sourceUri,
  resizeMode = 'cover',
  containerStyle,
  imageStyle,
  fallback,
  fadeDuration = 0,
  onError,
  onLoad,
  aspectAware = false,
  imageWidth,
  imageHeight,
  imageAspectRatio,
  blurhash,
  dominantColor,
  strategyOverride,
  cacheKey = null,
  allowSignedFallback = true,
  cachePolicy = 'memory',
}: StableImageProps) {
  const { uri, refreshUri } = useResolvedImageAsset({ src: sourceUri, allowSignedFallback });
  const epoch = useSyncExternalStore(subscribeMediaSession,getMediaSessionEpoch,getMediaSessionEpoch);
  const environment = getApiEnvironmentKey();
  const mounted = useRef(true);
  const active = useRef({ source: sourceUri, epoch: getMediaSessionEpoch() });
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const retry = useRef({ identity: sourceUri ? getMediaUrlIdentity(sourceUri) : '', used: false });
  const identity = JSON.stringify([epoch,environment,cacheKey,sourceUri ? getMediaUrlIdentity(sourceUri) : null]);
  // Refs are written after commit, never during render: a render React throws
  // away must not leave its values behind. Image events only arrive after
  // commit, so they always see the props of the frame on screen.
  useLayoutEffect(() => {
    active.current = { source: sourceUri, epoch: getMediaSessionEpoch() };
    if (retry.current.identity !== identity) retry.current = { identity, used: false };
  });
  const handleImageError = useCallback(() => {
    if (isRenewableMediaUrl(uri) && !retry.current.used) {
      retry.current.used = true;
      const epoch = getMediaSessionEpoch();
      void refreshUri().then((next) => {
        if (!mounted.current || active.current.source !== sourceUri || active.current.epoch !== epoch || epoch !== getMediaSessionEpoch()) return;
        if (!next || next === uri) onError?.();
      });
      return;
    }
    onError?.();
  }, [onError, refreshUri, sourceUri, uri]);
  // A signature refresh is the same asset, not a new image or a new animation.
  // Authorization/asset/actor changes instead replace the native recycling key
  // immediately; never keep a different or denied picture as a crossfade layer.
  const contentFit = toContentFit(resizeMode);
  // Generic callers never establish current public proof. Cache decoded bytes
  // in memory for this exact actor session, environment and asset identity only.
  const scopedCacheKey = uri ? JSON.stringify([epoch,environment,cacheKey,getMediaUrlIdentity(uri)]) : null;
  const imageSource = uri && scopedCacheKey ? { uri, cacheKey: scopedCacheKey } : null;
  const effectiveCachePolicy = cachePolicy === 'none' ? 'none' : 'memory';
  if (aspectAware) {
    const aspectStrategyOverride = strategyOverride ?? (resizeMode === 'cover' ? 'edge' : null);

    return (
      <View style={containerStyle}>
        {fallback}
        {uri ? (
          // Aspect-aware rendering intentionally skips the crossfade stack; all current call sites keep the default path.
          <AspectAwareMedia
            source={imageSource}
            imageWidth={imageWidth}
            imageHeight={imageHeight}
            imageAspectRatio={imageAspectRatio}
            blurhash={blurhash}
            dominantColor={dominantColor}
            cachePolicy={effectiveCachePolicy}
            style={[styles.imageLayer, imageStyle as StyleProp<ViewStyle>]}
            imageStyle={imageStyle}
            strategyOverride={aspectStrategyOverride}
            recyclingKey={identity}
            onError={handleImageError}
          />
        ) : null}
      </View>
    );
  }

  return (
    <View style={containerStyle}>
      {fallback}
      {imageSource ? (
        <ExpoImage
          key={identity}
          source={imageSource}
          contentFit={contentFit}
          cachePolicy={effectiveCachePolicy}
          recyclingKey={identity}
          transition={isRenewableMediaUrl(imageSource.uri) || scopedCacheKey ? 0 : fadeDuration}
          onLoad={(event) => onLoad?.(event.source ? {width:event.source.width,height:event.source.height} : undefined)}
          onError={handleImageError}
          style={[styles.imageLayer,imageStyle]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  imageLayer: {
    ...StyleSheet.absoluteFill,
  },
});

export default StableImage;
