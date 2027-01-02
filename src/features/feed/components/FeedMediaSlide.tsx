import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { FeedImage } from '@/src/features/feed/components/FeedImage';
import type { FeedViewerMedia } from '@/src/features/feed/components/feedComponentTypes';
import { useTheme } from '@/src/theme/ThemeProvider';

type FeedMediaSlideProps = {
  exposureActive?: boolean;
  media: FeedViewerMedia | null;
  imageIndex: number;
  viewportWidth?: number | null;
  viewportHeight?: number | null;
  allowDetailUpgrade?: boolean;
  onPress?: () => void;
  controlRef?: React.Ref<View>;
};

const getMediaAspectRatio = (media: FeedViewerMedia | null) => {
  if (!media) return null;
  if (typeof media.aspectRatio === 'number' && Number.isFinite(media.aspectRatio) && media.aspectRatio > 0) {
    return media.aspectRatio;
  }
  if (
    typeof media.width === 'number' &&
    typeof media.height === 'number' &&
    Number.isFinite(media.width) &&
    Number.isFinite(media.height) &&
    media.width > 0 &&
    media.height > 0
  ) {
    return media.width / media.height;
  }
  return null;
};

const getAspectClass = (aspectRatio: number | null) => {
  if (!aspectRatio || !Number.isFinite(aspectRatio) || aspectRatio <= 0) return 'unknown' as const;
  if (aspectRatio > 1.08) return 'landscape' as const;
  if (aspectRatio < 0.92) return 'portrait' as const;
  return 'square' as const;
};

export const FeedMediaSlide = React.memo(function FeedMediaSlide({
  media,
  exposureActive = false,
  imageIndex,
  viewportWidth,
  viewportHeight,
  allowDetailUpgrade = true,
  onPress,
  controlRef,
}: FeedMediaSlideProps) {
  const { theme } = useTheme();
  // Must be the same token the screen root and the inter-page scrim use, or a
  // slide edge shows as a different shade the moment media letterboxes.
  const placeholderSurface = theme.colors.runwayStage;
  const aspectRatio = getMediaAspectRatio(media);
  const aspectClass = getAspectClass(aspectRatio);

  if (!media) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.emptySlide, { backgroundColor: placeholderSurface }]}>
        <AppText variant="display">Image</AppText>
        {/* Default tone, not `inverse`: these sit on the stage, which is a light
            surface in the light theme — white-on-light was unreadable. */}
        <AppText variant="subtitle">No views yet</AppText>
        <AppText variant="body" tone="secondary" style={styles.slideBody}>
          This design does not have any media to browse.
        </AppText>
      </View>
    );
  }

  if (media.type === 'video') {
    return (
      <View style={[StyleSheet.absoluteFill, styles.videoSlide, { backgroundColor: placeholderSurface }]}>
        <AppText variant="display">Video</AppText>
        <AppText variant="subtitle">Video view</AppText>
        <AppText variant="body" tone="secondary" numberOfLines={2} style={styles.slideBody}>
          {media.label || 'Swipe to another view'}
        </AppText>
      </View>
    );
  }

  return (
    <Pressable
      ref={controlRef}
      onPress={onPress}
      disabled={!onPress}
      style={[StyleSheet.absoluteFill, styles.mediaFrame, { backgroundColor: placeholderSurface }]}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? `Show details for ${media.label || 'this design'}` : undefined}
    >
      <FeedImage
        designId={media.collectionId}
        exposureActive={exposureActive}
        id={media.id}
        displayUrl={media.displayUrl ?? media.url}
        thumbnailUrl={media.thumbnailUrl}
        previewUrl={media.previewUrl}
        fileId={media.fileId}
        blurHash={media.blurHash}
        dominantColor={media.dominantColor}
        label={media.label}
        style={styles.pageImage}
        sourceType={media.fileId ? 'feed-media-file' : 'feed-media-url'}
        imageIndex={imageIndex}
        viewportWidth={viewportWidth == null ? viewportWidth : Math.max(1,viewportWidth-8)}
        viewportHeight={viewportHeight == null ? viewportHeight : Math.max(1,viewportHeight-8)}
        naturalWidth={media.width}
        naturalHeight={media.height}
        aspectRatio={aspectRatio}
        aspectClass={aspectClass}
        frostedBackdrop
        allowDetailUpgrade={allowDetailUpgrade}
      />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  mediaFrame: { borderRadius:10, overflow:'hidden' },
  pageImage: {
    ...StyleSheet.absoluteFill,
    top:4,left:4,right:4,bottom:4,
    width: undefined,
    height: undefined,
  },
  videoSlide: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  emptySlide: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  slideBody: {
    marginTop: 4,
    textAlign: 'center',
  },
});
