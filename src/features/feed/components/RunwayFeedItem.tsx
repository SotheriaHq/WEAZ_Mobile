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
  /**
   * False under Reduce Motion. Only the scale is suppressed — the scrim and
   * chrome cross-fades stay, because a cross-fade is what Reduce Motion wants
   * *instead of* movement, not another thing to strip.
   */
  pageScaleEnabled: boolean;
  nativePagingFallback: boolean;
  reduceMotion: boolean;
  mediaItems: FeedViewerMedia[];
  activeMediaIndex: number;
  isActive: boolean;
  metadataOpen?: boolean;
  metadataFocusAllowed?:boolean;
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
  nativePagingFallback,
  reduceMotion,
  mediaItems,
  activeMediaIndex,
  isActive,
  metadataOpen=false,
  metadataFocusAllowed=false,
  renderVersion,
  actionRail,
  metaOverlay,
  badgeOverlay,
  onCarouselIndexChange,
  onContentPress,
}: RunwayFeedItemProps) {
  // Rows should skip on an unrelated feed re-render — every child here is
  // memoized and the comparator below is explicit. This label is how we learn
  // whether they actually do: the occurrence count in the `by=` breakdown says
  // how many rows re-rendered, and a row appearing at all on a navigation away
  // from the feed means the comparator is being defeated. See `RunwayFeedList`.
  useCommitCost('FeedItem');
  // Names the prop that defeated the comparator (or `mount`). Opening 🔔 from
  // Runway re-rendered every row, ×9 for 320ms, while the push waited behind
  // it (2026-10-21 trace); this says which input moved.
  useRenderCause('FeedItem', {
    collectionId,
    pageHeight,
    pageIndex,
    scrollY,
    scrimColor,
    pageScaleEnabled,
    nativePagingFallback,
    reduceMotion,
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

  // Geometry and rationale live in runwayTransitCurves.ts, which is pure and
  // unit-tested. Everything here does is bind those ranges to the shared native
  // scroll value — there is no transition maths in the component layer.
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

  // Scale is optional. When disabled (default), skip the transform entirely so
  // the compositor is not layering multi-megapixel bitmaps on every scroll frame.
  // getItemLayout still agrees on `pageHeight * index` either way — scale never
  // feeds back into row height.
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
        metadataOpen={metadataOpen}
        metadataFocusAllowed={metadataFocusAllowed}
        nativePagingFallback={nativePagingFallback}
        reduceMotion={reduceMotion}
        initialActiveIndex={activeMediaIndex}
        /* The dot row is chrome that happens to live inside the carousel, so it
           has to be handed the fade rather than wrapped by it — nesting the
           carousel under the chrome layer would fade the media too. */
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
  // Overlay/action elements are composed by the parent. The primitive version
  // captures their visible state so unrelated row updates can skip safely.
  (previous, next) =>
    previous.collectionId === next.collectionId &&
    previous.pageHeight === next.pageHeight &&
    previous.pageIndex === next.pageIndex &&
    previous.scrollY === next.scrollY &&
    previous.scrimColor === next.scrimColor &&
    previous.pageScaleEnabled === next.pageScaleEnabled &&
    previous.nativePagingFallback === next.nativePagingFallback && previous.reduceMotion === next.reduceMotion &&
    previous.mediaItems === next.mediaItems &&
    previous.activeMediaIndex === next.activeMediaIndex &&
    previous.isActive === next.isActive && previous.metadataOpen===next.metadataOpen && previous.metadataFocusAllowed===next.metadataFocusAllowed &&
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
