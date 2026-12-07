import { useEffect } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  type AppStateStatus,
} from 'react-native';
import { useIsFocused } from 'expo-router';


export const BAG_HEARTBEAT_PERIOD_MS = 4200;

const pulse = new Animated.Value(0);

export const bagHeartbeatScale = pulse.interpolate({
  inputRange: [0, 1],
  outputRange: [1, 1.06],
});

export const bagHeartbeatGlow = pulse.interpolate({
  inputRange: [0, 1],
  outputRange: [0, 0.85],
});

let subscribers = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let running: Animated.CompositeAnimation | null = null;
let appActive = AppState.currentState === 'active';
let reduceMotion = false;
type Removable = { remove(): void };
let appStateSubscription: Removable | null = null;
let reduceMotionSubscription: Removable | null = null;

const timing = (toValue: number, duration: number, easing = Easing.out(Easing.quad)) =>
  Animated.timing(pulse, {
    toValue,
    duration,
    easing,
    useNativeDriver: true,
    isInteraction: false,
  });

function beat() {
  running?.stop();
  const animation = Animated.sequence([
    timing(1, 140),
    timing(0.3, 120, Easing.inOut(Easing.quad)),
    timing(1, 150),
    timing(0, 400, Easing.inOut(Easing.quad)),
  ]);
  running = animation;
  animation.start(() => {
    if (running === animation) running = null;
  });
}

function canRun() {
  return subscribers > 0 && appActive && !reduceMotion;
}

function startClock() {
  if (timer || !canRun()) return;
  beat();
  timer = setInterval(beat, BAG_HEARTBEAT_PERIOD_MS);
}

function stopClock() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  running?.stop();
  running = null;
  pulse.setValue(0);
}

function handleAppState(next: AppStateStatus) {
  appActive = next === 'active';
  if (canRun()) startClock();
  else stopClock();
}

function handleReduceMotion(enabled: boolean) {
  reduceMotion = enabled;
  if (canRun()) startClock();
  else stopClock();
}

function subscribe() {
  subscribers += 1;
  if (subscribers === 1) {
    appActive = AppState.currentState === 'active';
    appStateSubscription = AppState.addEventListener('change', handleAppState);
    reduceMotionSubscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      handleReduceMotion,
    );
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(handleReduceMotion)
      .catch(() => undefined);
  }
  startClock();

  return () => {
    subscribers = Math.max(0, subscribers - 1);
    if (subscribers > 0) return;
    stopClock();
    appStateSubscription?.remove();
    appStateSubscription = null;
    reduceMotionSubscription?.remove();
    reduceMotionSubscription = null;
  };
}

export function useBagHeartbeat(live: boolean): boolean {
  const focused = useIsFocused();
  const active = live && focused;

  useEffect(() => (active ? subscribe() : undefined), [active]);

  return active;
}
