import React, { useCallback, useMemo } from 'react';
import { Animated, StyleSheet } from 'react-native';

import { useCommitCost, useRenderCause } from '@/src/perf/commitCost';
import { FeedMediaCarousel } from '@/src/features/feed/components/FeedMediaCarousel';
import type { FeedViewerMedia } from '@/src/features/feed/components/feedComponentTypes';
import {
  buildChromeCurve,
  buildScaleCurve,
  buildScrimCurve,
} from '@/src/features/feed/utils/runwayTransitCurves';

type RunwayFeedItemProps = {
  collectionId: string;
  pageHeight: number;
  pageIndex: number;
  scrollY: Animated.Value;
  scrimColor: string;
  pageScaleEnabled: boolean;
  mediaItems: FeedViewerMedia[];
  activeMediaIndex: number;
  isActive: boolean;
  renderVersion: string;
  actionRail: React.ReactNode;
  metaOverlay: React.ReactNode;
  badgeOverlay?: React.ReactNode;
  onCarouselIndexChange: (collectionId: string, nextIndex: number) => void;
  onContentPress: (collectionId: string) => void;
};

function RunwayFeedItemComponent({
  collectionId,
  pageHeight,
  pageIndex,
  scrollY,
  scrimColor,
  pageScaleEnabled,
  mediaItems,
  activeMediaIndex,
  isActive,
  renderVersion,
  actionRail,
  metaOverlay,
  badgeOverlay,
  onCarouselIndexChange,
  onContentPress,
}: RunwayFeedItemProps) {
  useCommitCost('FeedItem');
  useRenderCause('FeedItem', {
    collectionId,
    pageHeight,
    pageIndex,
    scrollY,
    scrimColor,
    pageScaleEnabled,
    mediaItems,
    activeMediaIndex,
    isActive,
    renderVersion,
    onCarouselIndexChange,
    onContentPress,
  });
  const handleActiveIndexChange = useCallback(
    (nextIndex: number) => {
      onCarouselIndexChange(collectionId, nextIndex);
    },
    [collectionId, onCarouselIndexChange],
  );
  const handleContentPress = useCallback(() => {
    onContentPress(collectionId);
  }, [collectionId, onContentPress]);

  const scrimOpacity = useMemo(
    () => scrollY.interpolate({ ...buildScrimCurve(pageIndex, pageHeight), extrapolate: 'clamp' }),
    [pageHeight, pageIndex, scrollY],
  );
  const pageScale = useMemo(
    () => scrollY.interpolate({ ...buildScaleCurve(pageIndex, pageHeight, pageScaleEnabled), extrapolate: 'clamp' }),
    [pageHeight, pageIndex, pageScaleEnabled, scrollY],
  );
  const chromeOpacity = useMemo(
    () => scrollY.interpolate({ ...buildChromeCurve(pageIndex, pageHeight), extrapolate: 'clamp' }),
    [pageHeight, pageIndex, scrollY],
  );

  return (
    <Animated.View
      style={[
        styles.page,
        { height: pageHeight },
        pageScaleEnabled ? { transform: [{ scale: pageScale }] } : null,
      ]}
    >
      <FeedMediaCarousel
        collectionId={collectionId}
        mediaItems={mediaItems}
        pageHeight={pageHeight}
        isActive={isActive}
        initialActiveIndex={activeMediaIndex}
        chromeOpacity={chromeOpacity}
        onActiveIndexChange={handleActiveIndexChange}
        onContentPress={handleContentPress}
      />
      {/* All three overlays position themselves absolutely against the page, so
          an absoluteFill wrapper leaves their geometry untouched and only adds
          the fade. box-none so the wrapper itself is invisible to touches while
          the rail's own buttons stay tappable. */}
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { opacity: chromeOpacity }]}>
        {badgeOverlay}
        {actionRail}
        {metaOverlay}
      </Animated.View>
      {/* Last child on purpose: the scrim covers the chrome as well as the media.
          The chrome is already fading faster on its own, so the two compound —
          which is the intent, since the rails are the worst offender.
          pointerEvents="none" keeps the rail tappable through it. */}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor, opacity: scrimOpacity }]}
      />
    </Animated.View>
  );
}

export const RunwayFeedItem = React.memo(
  RunwayFeedItemComponent,
  (previous, next) =>
    previous.collectionId === next.collectionId &&
    previous.pageHeight === next.pageHeight &&
    previous.pageIndex === next.pageIndex &&
    previous.scrollY === next.scrollY &&
    previous.scrimColor === next.scrimColor &&
    previous.pageScaleEnabled === next.pageScaleEnabled &&
    previous.mediaItems === next.mediaItems &&
    previous.activeMediaIndex === next.activeMediaIndex &&
    previous.isActive === next.isActive &&
    previous.renderVersion === next.renderVersion &&
    previous.onCarouselIndexChange === next.onCarouselIndexChange &&
    previous.onContentPress === next.onContentPress,
);

const styles = StyleSheet.create({
  page: {
    width: '100%',
    backgroundColor: 'transparent',
    position: 'relative',
    overflow: 'hidden',
  },
});
