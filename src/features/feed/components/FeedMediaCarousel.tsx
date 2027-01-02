import React, { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import { AccessibilityInfo, findNodeHandle, Animated, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { GestureDetector } from 'react-native-gesture-handler';
import { useAnimatedRef } from 'react-native-reanimated';
import { useRunwayPagerGesture, type RunwayPagerSettle } from '@/src/features/feed/hooks/useRunwayPagerGesture';
import { shouldMountRunwayAngle } from '@/src/features/feed/utils/runwayPagerPhysics';
import { useTheme } from '@/src/theme/ThemeProvider';
import { isUsableImageHttpUrl } from '@/src/hooks/useResolvedImageUri';
import { prefetchFeedImage } from '@/src/features/feed/media/mediaCache';
import { resolveFeedImagePrefetchTarget } from '@/src/features/feed/media/feedImageSourcePolicy';
import { trackMobileEvent } from '@/src/analytics/mobileAnalytics';
import { feedMediaDevLog, scrollDevLog } from '@/src/features/feed/utils/feedDiagnostics';
import { FeedMediaSlide } from '@/src/features/feed/components/FeedMediaSlide';
import type { FeedViewerMedia } from '@/src/features/feed/components/feedComponentTypes';

const normalizeStableUri = (value?: string | null) => {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized.length > 0 ? normalized : null;
};

const getAspectClass = (aspectRatio?: number | null) => {
  if (typeof aspectRatio !== 'number' || !Number.isFinite(aspectRatio) || aspectRatio <= 0) return 'unknown';
  if (aspectRatio > 1.08) return 'landscape';
  if (aspectRatio < 0.92) return 'portrait';
  return 'square';
};

type FeedMediaCarouselProps = {
  collectionId: string;
  mediaItems: FeedViewerMedia[];
  pageHeight: number;
  isActive: boolean;
  metadataOpen?: boolean;
  metadataFocusAllowed?:boolean;
  nativePagingFallback: boolean;
  reduceMotion: boolean;
  initialActiveIndex?: number;
  /**
   * The owning page's chrome fade, from RunwayFeedItem. The dot row is the one
   * piece of chrome that lives inside the carousel rather than in the page's
   * chrome layer, so without this it stays at full opacity through a vertical
   * swipe while the action rail, meta card and badge all fade — leaving two rows
   * of bright white pills as the most prominent moving thing on screen. Native
   * driven, so binding it costs no JS work per frame.
   */
  chromeOpacity?: Animated.AnimatedInterpolation<number>;
  onActiveIndexChange: (nextIndex: number) => void;
  onContentPress?: () => void;
};

/**
 * Horizontal image carousel for a single feed item.
 *
 * Uses ScrollView (not FlatList) so Android's NestedScrollingChild3
 * protocol is exercised directly. This prevents the outer vertical FlatList
 * from stealing horizontal gestures on low-end Android devices.
 *
 * The onScroll handler is intentionally omitted: dot-indicator position updates
 * only on momentum end, keeping the JS thread free during the drag so the
 * native scroll layer can respond instantly to touch on budget CPUs.
 * Every angle keeps a fixed-width frame for exact paging, but only the current
 * and adjacent frames mount media. This preserves direct ScrollView gestures
 * without paying the image/component cost for every angle.
 */
export const FeedMediaCarousel = React.memo(function FeedMediaCarousel({
  collectionId,
  mediaItems,
  pageHeight,
  isActive,
  metadataOpen=false,
  metadataFocusAllowed=false,
  nativePagingFallback,
  reduceMotion,
  initialActiveIndex = 0,
  chromeOpacity,
  onActiveIndexChange,
  onContentPress,
}: FeedMediaCarouselProps) {
  const { theme } = useTheme();
  const detailsOpener=useRef<View>(null);
  const previousMetadataOpen=useRef(false);
  useEffect(()=>{
    const wasOpen=previousMetadataOpen.current;
    previousMetadataOpen.current=metadataOpen;
    if(!wasOpen||metadataOpen||!isActive||!metadataFocusAllowed)return;
    const frame=requestAnimationFrame(()=>{
      const handle=detailsOpener.current?findNodeHandle(detailsOpener.current):null;
      if(handle!=null)AccessibilityInfo.setAccessibilityFocus(handle);
    });
    return()=>cancelAnimationFrame(frame);
  },[metadataOpen,isActive,metadataFocusAllowed]);
  const { width } = useWindowDimensions();
  const carouselRef = useAnimatedRef<ScrollView>();
  const navigatorRef = useRef<((index: number, expectedIdentity: string) => void) | null>(null);
  const pendingNavigatorIdentityRef = useRef<string | null>(null);
  const restoreNavigatorOnActivationRef = useRef(false);
  // Same collection/media can leave and re-enter the active reel. Every activation
  // has its own identity, so an old dot handler cannot act on a later activation.
  const [activation, setActivation] = useState({ active: isActive, epoch: 0 });
  if (activation.active !== isActive) setActivation({ active: isActive, epoch: activation.epoch + 1 });
  const horizontalGestureActiveRef = useRef(false);
  const pendingStructureRef = useRef<{ key: string; items: FeedViewerMedia[] } | null>(null);
  const selectedMediaIdRef = useRef<string | null>(mediaItems[initialActiveIndex]?.id ?? null);
  const previousIndexRef = useRef(initialActiveIndex);
  const initialActiveIndexRef = useRef(initialActiveIndex);
  const prevCollectionIdRef = useRef<string>(collectionId);
  const prevMediaIdentityRef = useRef<string>('');
  const prevWidthRef = useRef<number>(width);
  const [activeIndex, setActiveIndex] = useState(initialActiveIndex);
  // Slide frames sit on the runway stage. `runwayStage` rather than `bg`: a
  // not-yet-painted slide entering the viewport shows this colour, so it has to
  // be the stage matte exactly, and in the light theme the stage is a settled
  // neutral so the frame does not flash paper white on the way in.
  const slideFrameStyle = useMemo(
    () => [styles.slide, { width, backgroundColor: theme.colors.runwayStage }],
    [theme.colors.runwayStage, width],
  );

  const incomingMediaItems = useMemo(
    () =>
      mediaItems.map((item) => ({
        ...item,
        url: normalizeStableUri(item.url) ?? item.url,
        displayUrl: normalizeStableUri(item.displayUrl) ?? normalizeStableUri(item.url) ?? item.url,
        previewUrl: normalizeStableUri(item.previewUrl),
        thumbnailUrl: normalizeStableUri(item.thumbnailUrl),
        fileId: normalizeStableUri(item.fileId),
      })),
    [mediaItems],
  );

  const incomingIdentity = useMemo(
    () => JSON.stringify([collectionId, incomingMediaItems.map(item => item.id)]),
    [collectionId, incomingMediaItems],
  );
  const [presentedStructure, setPresentedStructure] = useState<{ collectionId: string; key: string; items: FeedViewerMedia[] }>(() => ({ collectionId, key: incomingIdentity, items: incomingMediaItems }));
  const structureMatches = presentedStructure.key === incomingIdentity || presentedStructure.collectionId !== collectionId;
  const stableMediaItems = structureMatches ? incomingMediaItems : presentedStructure.items;
  const mediaIdentity = structureMatches ? incomingIdentity : presentedStructure.key;
  const hasMultipleItems = stableMediaItems.length > 1;
  const safeActiveIndex = stableMediaItems.length ? Math.max(0, Math.min(activeIndex, stableMediaItems.length - 1)) : 0;
  useLayoutEffect(() => {
    if (presentedStructure.key === incomingIdentity) return;
    if (horizontalGestureActiveRef.current && presentedStructure.collectionId === collectionId) {
      pendingStructureRef.current = { key: incomingIdentity, items: incomingMediaItems };
      return;
    }
    pendingStructureRef.current = null;
    setPresentedStructure({ collectionId, key: incomingIdentity, items: incomingMediaItems });
  }, [collectionId, incomingIdentity, incomingMediaItems, presentedStructure.key, presentedStructure.collectionId]);

  const uniqueMediaIds = useMemo(
    () => Array.from(new Set(stableMediaItems.map((item) => item.id))),
    [stableMediaItems],
  );

  const uniqueDisplayUrls = useMemo(
    () => Array.from(new Set(stableMediaItems.map((item) => normalizeStableUri(item.displayUrl) ?? normalizeStableUri(item.url)).filter(Boolean))),
    [stableMediaItems],
  );

  useEffect(() => {
    if (!__DEV__) return;
    feedMediaDevLog('carousel-summary', {
      collectionId,
      mediaCount: stableMediaItems.length,
      uniqueMediaIds,
      uniqueDisplayUrls: uniqueDisplayUrls.length,
      activeIndex: safeActiveIndex,
      nextIndex: stableMediaItems.length > 1 ? Math.min(stableMediaItems.length - 1, safeActiveIndex + 1) : null,
      mountedIndices: stableMediaItems
        .map((_, index) => index)
        .filter((index) => shouldMountRunwayAngle(index, safeActiveIndex, isActive)),
    });
  }, [collectionId, isActive, safeActiveIndex, stableMediaItems.length, uniqueDisplayUrls, uniqueMediaIds]);

  useEffect(() => {
    if (!isActive || stableMediaItems.length < 2) return;
    let canceled = false;
    const warm = async (candidateIndex: number) => {
      if (canceled || candidateIndex < 0 || candidateIndex >= stableMediaItems.length) return;
      const candidate = stableMediaItems[candidateIndex];
      const target = resolveFeedImagePrefetchTarget({
        displayUrl: candidate.displayUrl ?? candidate.url, previewUrl: candidate.previewUrl,
        thumbnailUrl: candidate.thumbnailUrl, fileId: candidate.fileId,
      });
      if (!target.src || !isUsableImageHttpUrl(target.src)) return;
      // Same scoped cache key and shared low-RAM prefetch budget as the
      // vertical Runway, rather than a competing unscoped Glide model.
      await prefetchFeedImage({src:target.src,cacheKey:target.cacheKey,fileId:candidate.fileId,
        collectionId:candidate.collectionId,mediaIndex:candidateIndex});
    };
    void Promise.allSettled([warm(safeActiveIndex + 1), warm(safeActiveIndex - 1)]).then(() => {
      if (!canceled) void Promise.allSettled([warm(safeActiveIndex + 2), warm(safeActiveIndex - 2)]);
    });
    return () => { canceled = true; };
  }, [isActive, safeActiveIndex, stableMediaItems]);

  // Keep initialActiveIndex accessible in the reset effect without making it a dep.
  useEffect(() => {
    initialActiveIndexRef.current = initialActiveIndex;
  }, [initialActiveIndex]);

  // Reset carousel when collection identity, media identity, or screen width changes.
  // Never fires on a normal parent re-render with a new activeIndex after a user swipe.
  useEffect(() => {
    const collectionChanged = prevCollectionIdRef.current !== collectionId;
    const identityChanged = prevMediaIdentityRef.current !== mediaIdentity;
    const widthChanged = prevWidthRef.current !== width;

    prevCollectionIdRef.current = collectionId;
    prevMediaIdentityRef.current = mediaIdentity;
    prevWidthRef.current = width;

    if (!collectionChanged && !identityChanged && !widthChanged) return;
    if (collectionChanged || widthChanged) {
      horizontalGestureActiveRef.current = false;
      const pending = pendingStructureRef.current;
      pendingStructureRef.current = null;
      if (!collectionChanged && pending) setPresentedStructure({ collectionId, key: pending.key, items: pending.items });
    }
    if (!carouselRef.current || !stableMediaItems.length) return;

    const selectedIndex = collectionChanged ? -1 : stableMediaItems.findIndex(item => item.id === selectedMediaIdRef.current);
    const targetIndex = selectedIndex >= 0 ? selectedIndex : Math.max(0, Math.min(stableMediaItems.length - 1, initialActiveIndexRef.current));
    selectedMediaIdRef.current = stableMediaItems[targetIndex]?.id ?? null;
    // Mount/DTO revision at the same numeric angle needs no correction. The
    // dedicated mount path below alone owns non-zero initial placement.
    // Otherwise each newly windowed vertical row enqueues an extra scrollTo
    // and parent callback while the user is moving between designs.
    if (!collectionChanged && !widthChanged && targetIndex===previousIndexRef.current) return;
    previousIndexRef.current = targetIndex;
    setActiveIndex(targetIndex);
    onActiveIndexChange(targetIndex);
    requestAnimationFrame(() => {
      carouselRef.current?.scrollTo({ x: targetIndex * width, y: 0, animated: false });
    });
  }, [collectionId, mediaIdentity, stableMediaItems.length, width, onActiveIndexChange]);

  // Clamp active index when media item count shrinks below current position.
  useEffect(() => {
    if (!stableMediaItems.length) return;
    setActiveIndex((prev) => {
      const clamped = Math.min(prev, stableMediaItems.length - 1);
      if (clamped !== prev) previousIndexRef.current = clamped;
      return clamped;
    });
  }, [stableMediaItems.length]);

  // Scroll to initial position after mount when starting beyond index 0.
  useEffect(() => {
    if (initialActiveIndex <= 0 || !stableMediaItems.length) return;
    requestAnimationFrame(() => {
      carouselRef.current?.scrollTo({ x: initialActiveIndex * width, y: 0, animated: false });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commitCarouselOffset = useCallback(
    (offset: number, result?: RunwayPagerSettle) => {
      horizontalGestureActiveRef.current = false;
      pendingNavigatorIdentityRef.current = null;
      const measuredIndex = Math.max(
        0,
        Math.min(stableMediaItems.length - 1, Math.round(offset / width)),
      );
      const previousIndex = previousIndexRef.current;
      const jumpDistance = Math.abs(measuredIndex - previousIndex);
      const nextIndex = measuredIndex;

      previousIndexRef.current = nextIndex;
      selectedMediaIdRef.current = stableMediaItems[nextIndex]?.id ?? null;
      scrollDevLog('horizontal-carousel-index', {
        collectionId: stableMediaItems[nextIndex]?.collectionId ?? null,
        mediaId: stableMediaItems[nextIndex]?.id ?? null,
        previousIndex,
        nextIndex,
        jumpDistance,
        corrected: false,
        pagerOwner: result?.via === 'navigator' ? 'ui-navigator' : result ? 'ui-gesture' : 'native-accessibility',
        gestureAnchor: result?.anchor ?? null,
        velocity: result?.velocity ?? null,
        mountedIndices: stableMediaItems
          .map((_, index) => index)
          .filter((index) => shouldMountRunwayAngle(index, nextIndex, true)),
      });
      if (nextIndex !== previousIndex && result?.via !== 'navigator') {
        const nextMedia = stableMediaItems[nextIndex] ?? null;
        trackMobileEvent('media_angle_swiped', {
          sourceScreen: 'runway_feed',
          itemId: collectionId,
          mediaId: nextMedia?.id ?? null,
          fromIndex: previousIndex,
          toIndex: nextIndex,
          mediaCount: stableMediaItems.length,
          aspectClass: getAspectClass(nextMedia?.aspectRatio),
        });
      }
      setActiveIndex(nextIndex);
      if (nextIndex !== previousIndex) onActiveIndexChange(nextIndex);
      const pending = pendingStructureRef.current;
      if (pending) {
        pendingStructureRef.current = null;
        setPresentedStructure({ collectionId, key: pending.key, items: pending.items });
      }
    },
    [collectionId, onActiveIndexChange, stableMediaItems, width],
  );

  const handleScrollBeginDrag = useCallback(() => { horizontalGestureActiveRef.current = true; }, []);
  const settleToMeasuredIndex = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (nativePagingFallback) commitCarouselOffset(event.nativeEvent.contentOffset.x);
  }, [nativePagingFallback, commitCarouselOffset]);
  const handleScrollEndDrag = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = event.nativeEvent.contentOffset.x;
    const velocityX = event.nativeEvent.velocity?.x;
    if (!nativePagingFallback || (typeof velocityX === 'number' && Math.abs(velocityX) > 0.05)) return;
    if (Math.abs(offset - Math.round(offset / width) * width) > 1) return;
    commitCarouselOffset(offset);
  }, [nativePagingFallback, width, commitCarouselOffset]);
  const pagerIdentity = `${mediaIdentity}:${width}:${activation.epoch}`;
  const latestNavigatorRef = useRef({ identity: pagerIdentity, active: isActive });
  const carouselGesture = useRunwayPagerGesture({ axis: 'horizontal', scrollRef: carouselRef, pageSize: width,
    count: stableMediaItems.length, identity: pagerIdentity,
    enabled: isActive && hasMultipleItems && !nativePagingFallback, reduceMotion, navigatorRef,
    onStart: handleScrollBeginDrag, onSettled: result => commitCarouselOffset(result.offset, result),
  });
  useLayoutEffect(() => {
    const previous = latestNavigatorRef.current;
    latestNavigatorRef.current = { identity: pagerIdentity, active: isActive };
    const invalidatedNavigator = Boolean(pendingNavigatorIdentityRef.current && pendingNavigatorIdentityRef.current !== pagerIdentity);
    const wasMoving = horizontalGestureActiveRef.current;
    if (invalidatedNavigator) {
      pendingNavigatorIdentityRef.current = null;
      horizontalGestureActiveRef.current = false;
    }
    if (!isActive && previous.active && (invalidatedNavigator || wasMoving)) {
      // The shared pager canceled the stale UI-thread command. Restore only the
      // previously settled angle while this row is inactive, without animation.
      horizontalGestureActiveRef.current = false;
      restoreNavigatorOnActivationRef.current = true;
      carouselRef.current?.scrollTo({ x: previousIndexRef.current * width, y: 0, animated: false });
      const pending = pendingStructureRef.current;
      if (pending) {
        pendingStructureRef.current = null;
        setPresentedStructure({ collectionId, key: pending.key, items: pending.items });
      }
    }
    if (isActive && !previous.active && restoreNavigatorOnActivationRef.current) {
      restoreNavigatorOnActivationRef.current = false;
      carouselRef.current?.scrollTo({ x: previousIndexRef.current * width, y: 0, animated: false });
    }
  }, [pagerIdentity, isActive, width, collectionId, carouselRef]);
  const selectAngle = useCallback((index: number) => {
    if (!isActive || !hasMultipleItems || index === safeActiveIndex || horizontalGestureActiveRef.current ||
      !latestNavigatorRef.current.active || latestNavigatorRef.current.identity !== pagerIdentity) return;
    const navigate = navigatorRef.current;
    if (!navigate) return;
    pendingNavigatorIdentityRef.current = pagerIdentity;
    navigate(index, pagerIdentity);
  }, [isActive, hasMultipleItems, safeActiveIndex, pagerIdentity]);

  if (!stableMediaItems.length) {
    return (
      <View style={StyleSheet.absoluteFill}>
        <FeedMediaSlide media={null} imageIndex={0} viewportWidth={width} viewportHeight={pageHeight} onPress={onContentPress} />
      </View>
    );
  }

  if (!hasMultipleItems) {
    return (
      <View style={StyleSheet.absoluteFill}>
        <FeedMediaSlide
          media={stableMediaItems[0] ?? null}
          imageIndex={0}
          viewportWidth={width}
          viewportHeight={pageHeight}
          allowDetailUpgrade={isActive}
          onPress={onContentPress}
          controlRef={isActive?detailsOpener:undefined}
        />
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <GestureDetector gesture={carouselGesture}>
      <ScrollView
        ref={carouselRef}
        horizontal
        pagingEnabled={nativePagingFallback}
        bounces={false}
        directionalLockEnabled
        nestedScrollEnabled={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        // Only the settled vertical page accepts horizontal pans. Inactive
        // rows would otherwise compete with the outer FlatList for the
        // gesture at the start of a vertical drag — the "drags then goes"
        // feel that horizontal swipes never had.
        scrollEnabled={isActive && nativePagingFallback}
        onScrollBeginDrag={handleScrollBeginDrag}
        onMomentumScrollEnd={settleToMeasuredIndex}
        onScrollEndDrag={handleScrollEndDrag}
      >
        {stableMediaItems.map((item, index) => (
          <View key={item.id} style={slideFrameStyle}>
            {shouldMountRunwayAngle(index, safeActiveIndex, isActive) ? (
              <FeedMediaSlide
                media={item}
                exposureActive={isActive && index === safeActiveIndex}
                imageIndex={index}
                viewportWidth={width}
                viewportHeight={pageHeight}
                allowDetailUpgrade={isActive && index === safeActiveIndex}
                onPress={onContentPress}
                controlRef={isActive&&index===safeActiveIndex?detailsOpener:undefined}
              />
            ) : null}
          </View>
        ))}
      </ScrollView>
      </GestureDetector>

      {/* Dots update on momentum end only; no JS state during drag keeps the
          thread free and touch fully responsive on low-end Android devices.
          The opacity binding is the page's vertical transit fade, not anything
          this carousel drives — see the chromeOpacity prop. */}
      <Animated.View
        style={chromeOpacity ? [styles.dotRow, { opacity: chromeOpacity }] : styles.dotRow}
        pointerEvents={isActive ? 'box-none' : 'none'}>
        {stableMediaItems.map((_, index) => (
          <Pressable
            key={`${stableMediaItems[index]?.id ?? index}-${index}`}
            style={styles.dotTarget}
            disabled={!isActive}
            accessible={isActive}
            accessibilityRole="button"
            accessibilityLabel={`View image ${index + 1} of ${stableMediaItems.length}`}
            accessibilityState={{ selected: index === safeActiveIndex, disabled: !isActive }}
            onPress={() => selectAngle(index)}
          >
            <View
              pointerEvents="none"
              style={[
                styles.dot,
                {
                  backgroundColor: theme.colors.textInverse,
                  opacity: index === safeActiveIndex ? 1.0 : 0.38,
                  width: index === safeActiveIndex ? 18 : 6,
                },
              ]}
            />
          </Pressable>
        ))}
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  slide: {
    height: '100%',
    position: 'relative',
  },
  dotRow: {
    position: 'absolute',
    // Preserve the previous visual dot center while adding nonoverlapping 44pt targets.
    bottom: 95,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    zIndex: 6,
  },
  dotTarget: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
