import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { cancelAnimation, Easing, runOnJS, runOnUI, scrollTo, useAnimatedReaction, useScrollOffset, useSharedValue, withTiming,
  type AnimatedRef } from 'react-native-reanimated';
import { boundedRunwayDragOffset, classifyRunwayAxis, runwayPagerAnchor, runwaySnapDuration, runwaySnapTarget,
  shouldRefreshRunway, runwayVerticalReleaseDelta, type RunwayAxis } from '@/src/features/feed/utils/runwayPagerPhysics';

export type RunwayPagerSettle = { index: number; anchor: number; offset: number; durationMs: number; velocity: number;
  canceled: boolean; refresh: boolean; via?: 'navigator' };

export function useRunwayNativePagingFallback() {
  const [screenReader, setScreenReader] = useState(true);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isScreenReaderEnabled().then(value => { if (alive) setScreenReader(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => { alive = false; subscription.remove(); };
  }, []);
  return screenReader || Platform.OS === 'web';
}

export function useRunwayPagerGesture({
  axis, scrollRef, pageSize, count, identity, enabled, reduceMotion, refreshEnabled = false, onStart, onSettled, navigatorRef, activityRef, observeOffset = true,
}: {
  axis: RunwayAxis; scrollRef: AnimatedRef<any>; pageSize: number; count: number; identity: string;
  enabled: boolean; reduceMotion: boolean; refreshEnabled?: boolean;
  onStart?: () => void; onSettled: (settle: RunwayPagerSettle) => void;
  /** Optional direct navigator, guarded by the rendered collection/media/width identity. */
  navigatorRef?: MutableRefObject<((index: number, expectedIdentity: string) => void) | null>;
  /** Discrete JS admission probe: do not paint structural changes in the UI drag/snap.
   * Not a frame listener; used only at async result/correction boundaries. */
  activityRef?: MutableRefObject<(() => boolean) | null>;
  /** The inactive Android vertical pager does not subscribe to native scroll offsets. */
  observeOffset?: boolean;
}) {
  const currentOffset = useScrollOffset(observeOffset ? scrollRef : null);
  const size = useSharedValue(pageSize);
  const length = useSharedValue(count);
  const identityOnUI = useSharedValue(identity);
  const reduced = useSharedValue(reduceMotion);
  const canRefresh = useSharedValue(refreshEnabled);
  const commanded = useSharedValue(-1);
  const touchX = useSharedValue(0);
  const touchY = useSharedValue(0);
  const decision = useSharedValue(0);
  const anchor = useSharedValue(0);
  const startOffset = useSharedValue(0);
  const startTranslation = useSharedValue(0);
  const born = useSharedValue(0);
  const gestureIdentity = useSharedValue(identity);
  const serial = useSharedValue(0);
  const dragging = useSharedValue(false);
  const mounted = useRef(true);
  useLayoutEffect(() => {
    if (!activityRef) return;
    const active = () => dragging.value || commanded.value >= 0;
    activityRef.current = active;
    return () => { if(activityRef.current===active) activityRef.current=null; };
  }, [activityRef,dragging,commanded]);
  const callbacks = useRef({ onStart, onSettled, identity });
  callbacks.current = { onStart, onSettled, identity };

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    size.value = pageSize;
    length.value = count;
    reduced.value = reduceMotion;
    canRefresh.value = refreshEnabled;
  }, [pageSize, count, reduceMotion, refreshEnabled, size, length, reduced, canRefresh]);
  useLayoutEffect(() => {
    identityOnUI.value = identity;
    serial.value += 1;
    dragging.value = false;
    cancelAnimation(commanded);
    commanded.value = -1;
  }, [identity, identityOnUI, serial, dragging, commanded]);

  const begin = useCallback((key: string, ticket: number) => {
    if (mounted.current && callbacks.current.identity === key && serial.value === ticket) callbacks.current.onStart?.();
  }, [serial]);
  const settled = useCallback((key: string, ticket: number, payload: RunwayPagerSettle) => {
    // A completed UI snap may have queued this JS callback before a newer
    // gesture started. Only the still-current serial may commit position.
    if (mounted.current && callbacks.current.identity === key && serial.value === ticket) callbacks.current.onSettled(payload);
  }, [serial]);

  useAnimatedReaction(() => commanded.value, (offset) => {
    if (offset >= 0) scrollTo(scrollRef, axis === 'horizontal' ? offset : 0, axis === 'vertical' ? offset : 0, false);
  }, [axis, scrollRef]);

  const pager = useMemo(() => {
    const complete = (target: number, velocity: number, canceled: boolean, refresh: boolean, via?: 'navigator') => {
      'worklet';
      const ticket = serial.value;
      const key = gestureIdentity.value;
      const original = anchor.value;
      const page = size.value;
      const to = target * page;
      const from = commanded.value >= 0 ? commanded.value : currentOffset.value;
      const duration = runwaySnapDuration(Math.abs(to - from), velocity, page, reduced.value, axis === 'vertical');
      const finish = (finished?: boolean) => {
        'worklet';
        if (!finished || serial.value !== ticket || identityOnUI.value !== key) return;
        scrollTo(scrollRef, axis === 'horizontal' ? to : 0, axis === 'vertical' ? to : 0, false);
        commanded.value = -1;
        runOnJS(settled)(key, ticket, { index: target, anchor: original, offset: to, durationMs: Date.now() - born.value,
          velocity, canceled, refresh, ...(via ? { via } : {}) });
      };
      if (duration === 0) { finish(true); return; }
      commanded.value = from;
      commanded.value = withTiming(to, { duration, easing: Easing.out(Easing.cubic) }, finish);
    };

    // Direct dot selection shares the identical UI-thread animation, cancellation,
    // identity and settled callback as a swipe. No native second scroll owner.
    const navigateToIndex = (target: number, expectedIdentity: string) => {
      'worklet';
      if (axis !== 'horizontal' || identityOnUI.value !== expectedIdentity || dragging.value ||
        !Number.isInteger(target) || target < 0 || target >= length.value || size.value <= 1) return;
      const offset = commanded.value >= 0 ? commanded.value : currentOffset.value;
      serial.value += 1;
      cancelAnimation(commanded);
      anchor.value = runwayPagerAnchor(offset, size.value, length.value);
      born.value = Date.now();
      gestureIdentity.value = expectedIdentity;
      runOnJS(begin)(expectedIdentity, serial.value);
      complete(target, 0, false, false, 'navigator');
    };

    const gesture = Gesture.Pan()
      .enabled(enabled)
      .maxPointers(1)
      .manualActivation(true)
      .onTouchesDown((event, manager) => {
        const touch = event.allTouches[0];
        if (event.allTouches.length !== 1 || !touch) { manager.fail(); return; }
        touchX.value = touch.absoluteX;
        touchY.value = touch.absoluteY;
        decision.value = 0;
      })
      .onTouchesMove((event, manager) => {
        if (decision.value !== 0) return;
        const touch = event.allTouches[0];
        if (!touch || event.allTouches.length !== 1) { decision.value = -1; manager.fail(); return; }
        const next = classifyRunwayAxis(axis, touch.absoluteX - touchX.value, touch.absoluteY - touchY.value);
        if (next === 'claim') { decision.value = 1; manager.activate(); }
        else if (next === 'fail') { decision.value = -1; manager.fail(); }
      })
      .onStart(event => {
        cancelAnimation(commanded);
        serial.value += 1;
        const offset = commanded.value >= 0 ? commanded.value : currentOffset.value;
        startOffset.value = Math.max(0, offset);
        anchor.value = runwayPagerAnchor(offset, size.value, length.value);
        startTranslation.value = axis === 'horizontal' ? event.translationX : event.translationY;
        born.value = Date.now();
        gestureIdentity.value = identityOnUI.value;
        dragging.value = true;
        runOnJS(begin)(gestureIdentity.value, serial.value);
      })
      .onUpdate(event => {
        if (!dragging.value) return;
        const translation = (axis === 'horizontal' ? event.translationX : event.translationY) - startTranslation.value;
        commanded.value = boundedRunwayDragOffset(anchor.value, startOffset.value - translation, size.value, length.value);
      })
      .onEnd((event, success) => {
        if (!dragging.value) return;
        dragging.value = false;
        if (!success) { complete(anchor.value, 0, true, false); return; }
        const translation = (axis === 'horizontal' ? event.translationX : event.translationY) - startTranslation.value;
        const velocity = -(axis === 'horizontal' ? event.velocityX : event.velocityY);
        const offset = commanded.value >= 0 ? commanded.value : startOffset.value;
        const refresh = axis === 'vertical' && canRefresh.value && shouldRefreshRunway(anchor.value, translation, -velocity, size.value);
        const delta=axis==='vertical' && !reduced.value
          ? runwayVerticalReleaseDelta(anchor.value,startOffset.value,event.translationY,size.value)
          : offset-anchor.value*size.value;
        const target = refresh ? anchor.value : runwaySnapTarget(anchor.value,
          delta, velocity, size.value, length.value, axis === 'vertical' && !reduced.value);
        complete(target, velocity, false, refresh);
      })
      .onFinalize(() => {
        if (dragging.value) {
          dragging.value = false;
          complete(anchor.value, 0, true, false);
        }
      });
    return { gesture, navigateToIndex };
  }, [axis, enabled, scrollRef, currentOffset, size, length, reduced, canRefresh, commanded, anchor, touchX, touchY,
    decision, startOffset, startTranslation, born, gestureIdentity, identityOnUI, serial, dragging, begin, settled]);
  useEffect(() => {
    if (!navigatorRef) return;
    const select = (index: number, expectedIdentity: string) => {
      if (expectedIdentity !== identity) return;
      runOnUI(pager.navigateToIndex)(index, expectedIdentity);
    };
    navigatorRef.current = select;
    return () => { if (navigatorRef.current === select) navigatorRef.current = null; };
  }, [identity, navigatorRef, pager]);
  return pager.gesture;
}
