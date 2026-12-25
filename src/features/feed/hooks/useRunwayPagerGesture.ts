import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { cancelAnimation, Easing, runOnJS, scrollTo, useAnimatedReaction, useScrollOffset, useSharedValue, withTiming,
  type AnimatedRef } from 'react-native-reanimated';
import { boundedRunwayDragOffset, classifyRunwayAxis, runwayPagerAnchor, runwaySnapDuration, runwaySnapTarget,
  shouldRefreshRunway, type RunwayAxis } from '@/src/features/feed/utils/runwayPagerPhysics';

export type RunwayPagerSettle = { index: number; anchor: number; offset: number; durationMs: number; velocity: number;
  canceled: boolean; refresh: boolean };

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
  axis, scrollRef, pageSize, count, identity, enabled, reduceMotion, refreshEnabled = false, onStart, onSettled,
}: {
  axis: RunwayAxis; scrollRef: AnimatedRef<any>; pageSize: number; count: number; identity: string;
  enabled: boolean; reduceMotion: boolean; refreshEnabled?: boolean;
  onStart?: () => void; onSettled: (settle: RunwayPagerSettle) => void;
}) {
  const currentOffset = useScrollOffset(scrollRef);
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
  useEffect(() => {
    identityOnUI.value = identity;
    serial.value += 1;
    dragging.value = false;
    cancelAnimation(commanded);
    commanded.value = -1;
  }, [identity, identityOnUI, serial, dragging, commanded]);

  const begin = useCallback((key: string) => {
    if (mounted.current && callbacks.current.identity === key) callbacks.current.onStart?.();
  }, []);
  const settled = useCallback((key: string, payload: RunwayPagerSettle) => {
    if (mounted.current && callbacks.current.identity === key) callbacks.current.onSettled(payload);
  }, []);

  useAnimatedReaction(() => commanded.value, (offset) => {
    if (offset >= 0) scrollTo(scrollRef, axis === 'horizontal' ? offset : 0, axis === 'vertical' ? offset : 0, false);
  }, [axis, scrollRef]);

  const gesture = useMemo(() => {
    const complete = (target: number, velocity: number, canceled: boolean, refresh: boolean) => {
      'worklet';
      const ticket = serial.value;
      const key = gestureIdentity.value;
      const original = anchor.value;
      const page = size.value;
      const to = target * page;
      const from = commanded.value >= 0 ? commanded.value : currentOffset.value;
      const duration = runwaySnapDuration(Math.abs(to - from), velocity, page, reduced.value);
      const finish = (finished?: boolean) => {
        'worklet';
        if (!finished || serial.value !== ticket || identityOnUI.value !== key) return;
        scrollTo(scrollRef, axis === 'horizontal' ? to : 0, axis === 'vertical' ? to : 0, false);
        commanded.value = -1;
        runOnJS(settled)(key, { index: target, anchor: original, offset: to, durationMs: Date.now() - born.value,
          velocity, canceled, refresh });
      };
      if (duration === 0) { finish(true); return; }
      commanded.value = from;
      commanded.value = withTiming(to, { duration, easing: Easing.out(Easing.cubic) }, finish);
    };

    return Gesture.Pan()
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
        runOnJS(begin)(gestureIdentity.value);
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
        const target = refresh ? anchor.value : runwaySnapTarget(anchor.value,
          offset - anchor.value * size.value, velocity, size.value, length.value);
        complete(target, velocity, false, refresh);
      })
      .onFinalize(() => {
        if (dragging.value) {
          dragging.value = false;
          complete(anchor.value, 0, true, false);
        }
      });
  }, [axis, enabled, scrollRef, currentOffset, size, length, reduced, canRefresh, commanded, anchor, touchX, touchY,
    decision, startOffset, startTranslation, born, gestureIdentity, identityOnUI, serial, dragging, begin, settled]);
  return gesture;
}
