import React from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutRectangle,
  type TextStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import {
  GestureDetector,
  useCompetingGestures,
  useLongPressGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppText } from '@/components/ui/AppText';
import { StableImage } from '@/components/ui/StableImage';
import { glassRoleProps } from '@/components/ui/LiquidGlassFill';
import { WiezLiquidGlass } from '@/components/ui/WiezLiquidGlass';
import type { AruIconLookupName } from '@/src/icons/aruIconRegistry';
import { useTheme } from '@/src/theme/ThemeProvider';
import { measurePressHandler, useCommitCost } from '@/src/perf/commitCost';
import { perfRecordTouchQueue, perfTouchQueueMs } from '@/src/perf/wiezPerf';
import { navPerf } from '@/src/utils/navPerf';
import { tokens } from '@/src/styles/tokens';
import {
  getNativeIslandContentClearance,
  getNativeIslandLayout,
  NATIVE_ISLAND_NAV,
  useScreenChrome,
} from '@/src/system/ScreenChrome';

export { getNativeIslandContentClearance, getNativeIslandLayout, NATIVE_ISLAND_NAV };

const TAP_SLOP_PX = 8;

const SCROLL_DOCK_HOLD_MS = 110;
const SCROLL_DOCK_HOLD_SLOP_PX = 4;

const COMMIT_DEDUPE_MS = 400;
const PRESSED_KEY_MAX_MS = 1200;


const ACTIVE_GLYPH_SCALE = 1.09;
const ACTIVE_LABEL_SCALE = 1.06;

export type NativeIslandNavItem = {
  key: string;
  label: string;
  emoji: string;
  icon?: AruIconLookupName;
  avatarUri?: string | null;
  active?: boolean;
  disabled?: boolean;
  badge?: number;
  navFlow?: string;
  targetRoute?: string | null;
  targetParams?: Record<string, string>;
};

type NativeIslandBottomNavProps = {
  items: NativeIslandNavItem[];
  onSelect: (item: NativeIslandNavItem) => void;
  onPressIn?: (item: NativeIslandNavItem) => void;
  hidden?: boolean;
  lensTarget?: React.RefObject<View | null> | null;
};

export const NativeIslandTabIcon = React.memo(function NativeIslandTabIcon({
  label,
  emoji,
  icon,
  avatarUri,
  focused,
  badge,
  compact,
  itemKey,
  pressedKey,
  showPill = true,
}: {
  label: string;
  emoji: string;
  icon?: AruIconLookupName;
  avatarUri?: string | null;
  focused: boolean;
  badge?: number;
  compact?: boolean;
  showPill?: boolean;
  itemKey?: string;
  pressedKey: SharedValue<string | null>;
}) {
  const { theme } = useTheme();
  const lensHalo = React.useContext(IslandLensHaloContext);
  const activeGlass = theme.colors.navActiveGlass;
  const focusedValue = useSharedValue(focused);
  React.useLayoutEffect(() => {
    focusedValue.value = focused;
  }, [focused, focusedValue]);
  const pillStyle = useAnimatedStyle(() => {
    const pressed = pressedKey.value;
    const isActive = pressed != null ? pressed === itemKey : focusedValue.value;
    return {
      backgroundColor: activeGlass,
      opacity: isActive ? 1 : 0,
    };
  }, [activeGlass, focusedValue, itemKey, pressedKey]);

  const inactiveGlyphOpacity = avatarUri ? 0.82 : icon ? 1 : 0.76;
  const glyphStyle = useAnimatedStyle(() => {
    const pressed = pressedKey.value;
    const isActive = pressed != null ? pressed === itemKey : focusedValue.value;
    return {
      opacity: isActive ? 1 : inactiveGlyphOpacity,
      transform: [{ scale: isActive ? ACTIVE_GLYPH_SCALE : 1 }],
    };
  }, [focusedValue, inactiveGlyphOpacity, itemKey, pressedKey]);

  const activeLabelStyle = useAnimatedStyle(() => {
    const pressed = pressedKey.value;
    const isActive = pressed != null ? pressed === itemKey : focusedValue.value;
    return { opacity: isActive ? 1 : 0 };
  }, [focusedValue, itemKey, pressedKey]);

  const inactiveLabelStyle = useAnimatedStyle(() => {
    const pressed = pressedKey.value;
    const isActive = pressed != null ? pressed === itemKey : focusedValue.value;
    return { opacity: isActive ? 0 : 1 };
  }, [focusedValue, itemKey, pressedKey]);

  const labelScaleStyle = useAnimatedStyle(() => {
    const pressed = pressedKey.value;
    const isActive = pressed != null ? pressed === itemKey : focusedValue.value;
    return { transform: [{ scale: isActive ? ACTIVE_LABEL_SCALE : 1 }] };
  }, [focusedValue, itemKey, pressedKey]);

  const chipStyle = [styles.tabChip, compact && styles.tabChipCompact];

  return (
    <View style={styles.tabIconWrap}>
      <View style={styles.tabGlyphWrap}>
        <View style={chipStyle}>
          {/* The frosted fill, always mounted and crossfaded underneath the
              glyph. Absolutely filled so it cannot affect the stack's layout,
              and clipped to the pill by the chip's own radius. The docks use
              the shared gliding indicator instead (`showPill={false}`). */}
          {showPill ? (
            <Animated.View style={[styles.tabChipFill, pillStyle]} pointerEvents="none" />
          ) : null}
          <View style={styles.tabGlyphStack}>
            <Animated.View style={[styles.tabEmojiWrap, glyphStyle]}>
              {avatarUri ? (
                <StableImage
                  uri={avatarUri}
                  resizeMode="cover"
                  containerStyle={styles.tabAvatar}
                  imageStyle={styles.tabAvatarFill}
                />
              ) : icon ? (
                <View style={styles.tabAruIconBox}>
                  <Animated.View style={inactiveLabelStyle}>
                    <AruIcon name={icon} size={20} active={false} />
                  </Animated.View>
                  <Animated.View pointerEvents="none" style={[styles.tabAruIconActive, activeLabelStyle]}>
                    <AruIcon name={icon} size={20} active />
                  </Animated.View>
                </View>
              ) : (
                <AppText variant="title" style={styles.tabEmoji}>
                  {emoji}
                </AppText>
              )}
            </Animated.View>
            <Animated.View style={[styles.tabLabelWrap, labelScaleStyle]}>
              <Animated.View style={inactiveLabelStyle}>
                <AppText
                  variant="captionBold"
                  tone="secondary"
                  numberOfLines={1}
                  style={[styles.tabLabelBase, lensHalo]}
                  maxFontSizeMultiplier={1.2}
                >
                  {label}
                </AppText>
              </Animated.View>
              <Animated.View
                pointerEvents="none"
                style={[styles.tabLabelActive, activeLabelStyle]}
              >
                <AppText
                  variant="captionBold"
                  tone="primary"
                  numberOfLines={1}
                  style={[styles.tabLabelBase, lensHalo]}
                  maxFontSizeMultiplier={1.2}
                >
                  {label}
                </AppText>
              </Animated.View>
            </Animated.View>
          </View>
        </View>
        {typeof badge === 'number' && badge > 0 ? (
          <View style={styles.badgeWrap} pointerEvents="none">
            <View style={[styles.badge, { backgroundColor: theme.colors.badgeRed }]}>
              <AppText variant="badgeLabel" tone="inverse">
                {badge > 99 ? '99+' : badge}
              </AppText>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
});

type DockHandlers = {
  pressIn: (item: NativeIslandNavItem, event?: GestureResponderEvent) => void;
  press: (item: NativeIslandNavItem) => void;
  measure: (key: string, node: View | null) => void;
};

type ChipFrame = { x: number; y: number; w: number; h: number };


const INDICATOR_INSET_X = 4;
const INDICATOR_MAX_HEIGHT = 48;

function useDockMeasure(handlersRef: React.MutableRefObject<DockHandlers>, itemKey: string) {
  const itemRef = React.useRef<View>(null);
  const onItemLayout = React.useCallback(
    () => handlersRef.current.measure(itemKey, itemRef.current),
    [handlersRef, itemKey],
  );
  return { itemRef, onItemLayout };
}

const IslandActiveIndicator = React.memo(function IslandActiveIndicator({
  frames,
  framesTick,
  getFrame,
  pressedKey,
  settledKey,
}: {
  frames: SharedValue<Record<string, ChipFrame>>;
  framesTick: number;
  getFrame: (key: string) => ChipFrame | undefined;
  pressedKey: SharedValue<string | null>;
  settledKey: string | null;
}) {
  const { theme, scheme } = useTheme();
  const glass = glassRoleProps('brandSoft', theme.colors, scheme);
  const settled = useSharedValue<string | null>(settledKey);
  React.useLayoutEffect(() => {
    settled.value = settledKey;
  }, [settledKey, settled]);

  const settledFrame = settledKey ? getFrame(settledKey) : undefined;
  void framesTick;
  const glassW = settledFrame?.w ?? 0;
  const glassH = settledFrame?.h ?? 0;
  const baseWidth = useSharedValue(glassW);
  React.useLayoutEffect(() => {
    if (glassW > 0) baseWidth.value = glassW;
  }, [glassW, baseWidth]);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const w = useSharedValue(0);
  const h = useSharedValue(0);
  const visible = useSharedValue(0);

  useAnimatedReaction(
    () => {
      const key = pressedKey.value ?? settled.value;
      const frame = key ? frames.value[key] : undefined;
      return frame ? [frame.x, frame.y, frame.w, frame.h] : null;
    },
    (next, previous) => {
      if (!next) {
        visible.value = 0;
        return;
      }
      if (
        previous &&
        Math.abs(previous[0] - next[0]) < 0.5 &&
        Math.abs(previous[1] - next[1]) < 0.5 &&
        Math.abs(previous[2] - next[2]) < 0.5 &&
        Math.abs(previous[3] - next[3]) < 0.5
      ) {
        return;
      }
      x.value = next[0];
      y.value = next[1];
      w.value = next[2];
      h.value = next[3];
      visible.value = 1;
    },
  );

  const indicatorStyle = useAnimatedStyle(() => {
    const base = baseWidth.value > 0 ? baseWidth.value : Math.max(w.value, 1);
    return {
      opacity: visible.value,
      top: y.value,
      height: h.value,
      width: base,
      transform: [
        { translateX: x.value + (w.value - base) / 2 },
        { scaleX: w.value > 0 ? w.value / base : 1 },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.activeIndicator, indicatorStyle]}>
      {glassW > 0 && glassH > 0 ? (
        <WiezLiquidGlass
          mode="lightweight"
          intensity="regular"
          {...glass}
          borderRadius={9999}
          pointerEvents="none"
          style={{ width: glassW, height: glassH }}
        />
      ) : null}
    </Animated.View>
  );
});

const FixedDockButton = React.memo(
  function FixedDockButton({
    item,
    focused,
    compact,
    pressedKey,
    handlersRef,
  }: {
    item: NativeIslandNavItem;
    focused: boolean;
    compact: boolean;
    pressedKey: SharedValue<string | null>;
    handlersRef: React.MutableRefObject<DockHandlers>;
  }) {
    const itemKey = item.key;
    const disabled = Boolean(item.disabled);
    const routeFromTouchDown = React.useCallback(() => {
      handlersRef.current.pressIn(item);
    }, [handlersRef, item]);
    const tap = useTapGesture({
      enabled: !disabled,
      onBegin: () => {
        'worklet';
        pressedKey.value = itemKey;
        scheduleOnRN(routeFromTouchDown);
      },
    });
    const { itemRef, onItemLayout } = useDockMeasure(handlersRef, itemKey);
    return (
      <GestureDetector gesture={tap}>
        <Pressable
          ref={itemRef}
          accessibilityRole="tab"
          accessibilityState={{ selected: focused, disabled: item.disabled }}
          accessibilityLabel={item.label}
          disabled={item.disabled}
          onPress={disabled ? undefined : () => handlersRef.current.press(item)}
          onLayout={onItemLayout}
          style={({ pressed }) => [styles.navItem, item.disabled && styles.navItemDisabled, pressed && styles.navItemPressed]}
        >
          <NativeIslandTabIcon
            label={item.label}
            emoji={item.emoji}
            icon={item.icon}
            avatarUri={item.avatarUri}
            focused={focused}
            itemKey={item.disabled ? undefined : item.key}
            pressedKey={pressedKey}
            badge={item.badge}
            compact={compact}
            showPill={false}
          />
        </Pressable>
      </GestureDetector>
    );
  },
  (prev, next) =>
    prev.focused === next.focused &&
    prev.compact === next.compact &&
    prev.pressedKey === next.pressedKey &&
    prev.handlersRef === next.handlersRef &&
    prev.item.key === next.item.key &&
    prev.item.label === next.item.label &&
    prev.item.emoji === next.item.emoji &&
    prev.item.icon === next.item.icon &&
    prev.item.avatarUri === next.item.avatarUri &&
    prev.item.badge === next.item.badge &&
    prev.item.disabled === next.item.disabled &&
    prev.item.navFlow === next.item.navFlow &&
    prev.item.targetRoute === next.item.targetRoute &&
    JSON.stringify(prev.item.targetParams ?? null) === JSON.stringify(next.item.targetParams ?? null),
);

const USE_LIVE_BLUR = Platform.OS === 'ios';

const IslandLensHaloContext = React.createContext<TextStyle | null>(null);

const IslandGlass = React.memo(function IslandGlass({
  scheme,
  theme,
  islandWidth,
  lensTarget,
}: {
  scheme: ReturnType<typeof useTheme>['scheme'];
  theme: ReturnType<typeof useTheme>['theme'];
  islandWidth: number;
  lensTarget: React.RefObject<View | null> | null;
}) {
  const iosFillColor = scheme === 'dark' ? tokens.island.blurDark : tokens.island.blurLight;
  const fallbackTint =
    scheme === 'dark'
      ? tokens.liquidGlass.fallbackTint.islandDark
      : tokens.liquidGlass.fallbackTint.islandLight;

  return (
    <>
      {USE_LIVE_BLUR ? (
        <>
          <BlurView
            tint={scheme === 'dark' ? 'dark' : 'light'}
            intensity={scheme === 'dark' ? 90 : 80}
            style={[StyleSheet.absoluteFill, styles.navBlur]}
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              styles.navGlassFill,
              {
                backgroundColor: iosFillColor,
                borderRadius: NATIVE_ISLAND_NAV.radius,
              },
            ]}
          />
        </>
      ) : (
        <WiezLiquidGlass
          mode={lensTarget ? 'enhanced' : 'lightweight'}
          blurTarget={lensTarget ?? undefined}
          blurRadius={lensTarget ? 4 : undefined}
          intensity="prominent"
          fallbackTintAlpha={fallbackTint}
          highlightIntensity={lensTarget ? 1 : tokens.liquidGlass.fallbackTint.surfaceHighlight}
          borderRadius={NATIVE_ISLAND_NAV.radius}
          initialSize={{ width: islandWidth, height: NATIVE_ISLAND_NAV.height }}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
      )}
    </>
  );
});

export const NativeIslandBottomNav = React.memo(
  NativeIslandBottomNavImpl,
  (prev, next) =>
    prev.hidden === true && next.hidden === true
      ? true
      : prev.items === next.items &&
        prev.onSelect === next.onSelect &&
        prev.onPressIn === next.onPressIn &&
        prev.hidden === next.hidden &&
        prev.lensTarget === next.lensTarget,
);

function NativeIslandBottomNavImpl({
  items,
  onSelect,
  onPressIn,
  hidden = false,
  lensTarget = null,
}: NativeIslandBottomNavProps) {
  useCommitCost('Island');
  const { scheme, theme } = useTheme();
  const activeLensTarget = !USE_LIVE_BLUR && !hidden ? lensTarget : null;
  const lensHalo = activeLensTarget
    ? scheme === 'dark'
      ? tokens.liquidGlass.lensLegibility.dark
      : tokens.liquidGlass.lensLegibility.light
    : null;
  const { windowWidth, islandLayout } = useScreenChrome();
  const { bottomOffset, sideOffset, islandWidth } = islandLayout;
  const scrollableDock = items.length > 6;
  const compact = !scrollableDock && (items.length >= 6 || windowWidth < 380);
  const [immediateActiveKey, setImmediateActiveKey] = React.useState<string | null>(null);
  const [immediateActiveNavFlow, setImmediateActiveNavFlow] = React.useState<string | null>(null);
  const pressedKey = useSharedValue<string | null>(null);
  const pressedKeyResetRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommitRef = React.useRef<{ key: string; at: number } | null>(null);

  React.useEffect(() => {
    if (!immediateActiveKey || !immediateActiveNavFlow) return;
    navPerf.activeIndicatorVisible(immediateActiveNavFlow);
  }, [immediateActiveKey, immediateActiveNavFlow]);

  React.useEffect(() => {
    if (!immediateActiveKey) return;
    const confirmed = items.some((item) => item.key === immediateActiveKey && item.active);
    const stillExists = items.some((item) => item.key === immediateActiveKey);
    if (confirmed || !stillExists) {
      setImmediateActiveKey(null);
      setImmediateActiveNavFlow(null);
    }
  }, [immediateActiveKey, items]);

  React.useEffect(() => {
    const pressed = pressedKey.value;
    if (!pressed) return;
    const confirmed = items.some((item) => item.key === pressed && item.active);
    const stillExists = items.some((item) => item.key === pressed);
    if (confirmed || !stillExists) {
      pressedKey.value = null;
      if (pressedKeyResetRef.current) {
        clearTimeout(pressedKeyResetRef.current);
        pressedKeyResetRef.current = null;
      }
    }
  }, [items, pressedKey]);

  React.useEffect(() => {
    return () => {
      if (pressedKeyResetRef.current) clearTimeout(pressedKeyResetRef.current);
    };
  }, []);

  const paintCandidate = React.useCallback((item: NativeIslandNavItem) => {
    const navFlow = item.navFlow ?? item.key;
    const targetRoute = item.targetRoute ?? undefined;
    pressedKey.value = item.key;
    if (pressedKeyResetRef.current) clearTimeout(pressedKeyResetRef.current);
    pressedKeyResetRef.current = setTimeout(() => {
      pressedKeyResetRef.current = null;
      if (pressedKey.value === item.key) {
        pressedKey.value = null;
        navPerf.mark('optimistic_active_expired', item.key);
      }
      setImmediateActiveKey((current) => (current === item.key ? null : current));
      setImmediateActiveNavFlow((current) => (current === navFlow ? null : current));
    }, PRESSED_KEY_MAX_MS);
    navPerf.tapPressIn(navFlow, { target: targetRoute });
    navPerf.optimisticActiveSet(navFlow, { target: targetRoute });
    navPerf.tap(navFlow);
    navPerf.pressedFeedbackVisible(navFlow);
    navPerf.activeIndicatorIntent(navFlow);
    navPerf.activeIndicatorVisible(navFlow);
  }, [pressedKey]);

  const commitSelection = React.useCallback(
    (item: NativeIslandNavItem) => {
      const now = Date.now();
      const last = lastCommitRef.current;
      if (last && last.key === item.key && now - last.at < COMMIT_DEDUPE_MS) return;
      lastCommitRef.current = { key: item.key, at: now };
      onPressIn?.(item);
      onSelect(item);
    },
    [onPressIn, onSelect],
  );

  const handleFixedPressIn = React.useCallback(
    (item: NativeIslandNavItem, event?: GestureResponderEvent) => {
      const queuedMs = perfTouchQueueMs(event?.nativeEvent?.timestamp);
      paintCandidate(item);
      perfRecordTouchQueue(queuedMs);
      measurePressHandler(() => {
        commitSelection(item);
      });
    },
    [commitSelection, paintCandidate],
  );

  const handleFixedPress = React.useCallback(
    (item: NativeIslandNavItem) => {
      commitSelection(item);
    },
    [commitSelection],
  );

  const chipFrames = useSharedValue<Record<string, ChipFrame>>({});
  const jsChipFramesRef = React.useRef<Record<string, ChipFrame>>({});
  const itemNodesRef = React.useRef<Record<string, View | null>>({});
  const fixedLayerRef = React.useRef<View>(null);
  const scrollRowRef = React.useRef<View>(null);
  const [chipFramesTick, setChipFramesTick] = React.useState(0);
  const storeDropletFrame = React.useCallback(
    (key: string, cell: LayoutRectangle) => {
      if (cell.width <= 0 || cell.height <= 0) return;
      const w = Math.max(cell.width - INDICATOR_INSET_X * 2, 0);
      const h = Math.min(cell.height - INDICATOR_INSET_X * 2, INDICATOR_MAX_HEIGHT);
      const next: ChipFrame = {
        x: cell.x + (cell.width - w) / 2,
        y: cell.y + (cell.height - h) / 2,
        w,
        h,
      };
      const previous = jsChipFramesRef.current[key];
      if (
        previous &&
        Math.abs(previous.x - next.x) < 0.5 &&
        Math.abs(previous.y - next.y) < 0.5 &&
        Math.abs(previous.w - next.w) < 0.5 &&
        Math.abs(previous.h - next.h) < 0.5
      ) {
        return;
      }
      jsChipFramesRef.current = { ...jsChipFramesRef.current, [key]: next };
      chipFrames.value = jsChipFramesRef.current;
      setChipFramesTick((tick) => tick + 1);
    },
    [chipFrames],
  );
  const measureDockItem = React.useCallback(
    (key: string, node: View | null) => {
      itemNodesRef.current[key] = node;
      const layer = scrollableDock ? scrollRowRef.current : fixedLayerRef.current;
      if (!node || !layer) return;
      try {
        node.measureLayout(
          layer,
          (x, y, width, height) => storeDropletFrame(key, { x, y, width, height }),
          () => undefined,
        );
      } catch {
        delete itemNodesRef.current[key];
      }
    },
    [scrollableDock, storeDropletFrame],
  );
  const remeasureDock = React.useCallback(() => {
    for (const [key, node] of Object.entries(itemNodesRef.current)) measureDockItem(key, node);
  }, [measureDockItem]);
  const getChipFrame = React.useCallback((key: string) => jsChipFramesRef.current[key], []);

  const dockHandlersRef = React.useRef<DockHandlers>({
    pressIn: handleFixedPressIn,
    press: handleFixedPress,
    measure: measureDockItem,
  });
  dockHandlersRef.current = {
    pressIn: handleFixedPressIn,
    press: handleFixedPress,
    measure: measureDockItem,
  };

  const settledKey =
    immediateActiveKey ??
    items.find((item) => item.active && !item.disabled)?.key ??
    null;

  if (items.length === 0) {
    return null;
  }

  const activeIndicator = (
    <IslandActiveIndicator
      frames={chipFrames}
      framesTick={chipFramesTick}
      getFrame={getChipFrame}
      pressedKey={pressedKey}
      settledKey={settledKey}
    />
  );
  const fixedDockButtons = scrollableDock
    ? null
    : items.map((item) => (
        <FixedDockButton
          key={item.key}
          item={item}
          focused={item.key === settledKey && !item.disabled}
          compact={compact}
          pressedKey={pressedKey}
          handlersRef={dockHandlersRef}
        />
      ));

  return (
    <View
      pointerEvents={hidden ? 'none' : 'box-none'}
      style={hidden ? styles.hiddenDock : StyleSheet.absoluteFill}
    >
      <View
        style={[
          styles.navWrap,
          {
            left: sideOffset,
            width: islandWidth,
            bottom: bottomOffset,
            height: NATIVE_ISLAND_NAV.height,
            borderRadius: NATIVE_ISLAND_NAV.radius,
            shadowColor: scheme === 'dark' ? tokens.island.shadowDark : tokens.island.shadowLight,
            shadowOpacity: scheme === 'dark' ? 0.85 : 0.22,
            shadowRadius: 36,
            elevation: Platform.OS === 'android' ? 0 : 20,
          },
        ]}
      >
        <IslandGlass
          scheme={scheme}
          theme={theme}
          islandWidth={islandWidth}
          lensTarget={activeLensTarget}
        />
        <IslandLensHaloContext.Provider value={lensHalo}>
          <View style={styles.navItems}>
            {scrollableDock ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                bounces={false}
                overScrollMode="never"
                directionalLockEnabled
                contentContainerStyle={styles.scrollDockContent}
                style={styles.scrollDock}
              >
                {/* The measured layer: droplet and chips share its coordinates. */}
                <View ref={scrollRowRef} onLayout={remeasureDock} style={styles.scrollDockRow}>
                  {activeIndicator}
                  {items.map((item) => (
                    <ScrollDockButton
                      key={item.key}
                      item={item}
                      focused={item.key === settledKey && !item.disabled}
                      pressedKey={pressedKey}
                      handlersRef={dockHandlersRef}
                    />
                  ))}
                </View>
              </ScrollView>
            ) : (
              <View ref={fixedLayerRef} onLayout={remeasureDock} style={styles.navModeLayer}>
                {/* Droplet first, so the emoji and label sit on the glass. */}
                {activeIndicator}
                <View style={[styles.dockItemsRow, styles.expandedItemsLayer]}>{fixedDockButtons}</View>
              </View>
            )}
          </View>
        </IslandLensHaloContext.Provider>
      </View>
    </View>
  );
}

const ScrollDockButton = React.memo(
  function ScrollDockButton({
    item,
    focused,
    pressedKey,
    handlersRef,
  }: {
    item: NativeIslandNavItem;
    focused: boolean;
    pressedKey: SharedValue<string | null>;
    handlersRef: React.MutableRefObject<DockHandlers>;
  }) {
    const itemKey = item.key;
    const disabled = Boolean(item.disabled);
    const routeFromGesture = React.useCallback(() => {
      handlersRef.current.pressIn(item);
    }, [handlersRef, item]);
    const hold = useLongPressGesture({
      enabled: !disabled,
      minDuration: SCROLL_DOCK_HOLD_MS,
      maxDistance: SCROLL_DOCK_HOLD_SLOP_PX,
      onActivate: () => {
        'worklet';
        pressedKey.value = itemKey;
        scheduleOnRN(routeFromGesture);
      },
    });
    const tap = useTapGesture({
      enabled: !disabled,
      maxDistance: TAP_SLOP_PX,
      onActivate: () => {
        'worklet';
        pressedKey.value = itemKey;
        scheduleOnRN(routeFromGesture);
      },
    });
    const press = useCompetingGestures(hold, tap);
    const { itemRef, onItemLayout } = useDockMeasure(handlersRef, itemKey);
    return (
      <GestureDetector gesture={press}>
        <Pressable
          ref={itemRef}
          accessibilityRole="tab"
          accessibilityState={{ selected: focused, disabled: item.disabled }}
          accessibilityLabel={item.label}
          disabled={item.disabled}
          onPress={disabled ? undefined : () => handlersRef.current.press(item)}
          onLayout={onItemLayout}
          style={({ pressed }) => [
            styles.navItemScroll,
            item.disabled && styles.navItemDisabled,
            pressed && styles.navItemPressed,
          ]}
        >
          <NativeIslandTabIcon
            label={item.label}
            emoji={item.emoji}
            icon={item.icon}
            avatarUri={item.avatarUri}
            focused={focused}
            itemKey={item.disabled ? undefined : item.key}
            pressedKey={pressedKey}
            badge={item.badge}
            compact={false}
            showPill={false}
          />
        </Pressable>
      </GestureDetector>
    );
  },
  (prev, next) =>
    prev.focused === next.focused &&
    prev.pressedKey === next.pressedKey &&
    prev.handlersRef === next.handlersRef &&
    sameDockItem(prev.item, next.item),
);

function sameDockItem(prev: NativeIslandNavItem, next: NativeIslandNavItem): boolean {
  return (
    prev.key === next.key &&
    prev.label === next.label &&
    prev.emoji === next.emoji &&
    prev.icon === next.icon &&
    prev.avatarUri === next.avatarUri &&
    prev.badge === next.badge &&
    prev.disabled === next.disabled &&
    prev.navFlow === next.navFlow &&
    prev.targetRoute === next.targetRoute &&
    JSON.stringify(prev.targetParams ?? null) === JSON.stringify(next.targetParams ?? null)
  );
}

const styles = StyleSheet.create({
  hiddenDock: {
    display: 'none',
  },
  navWrap: {
    position: 'absolute',
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    shadowOffset: { width: 0, height: 8 },
    zIndex: 100,
  },
  navGlassFill: {
    borderWidth: 0,
  },
  navBlur: {
    borderRadius: NATIVE_ISLAND_NAV.radius,
    overflow: 'hidden',
  },
  navItems: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: NATIVE_ISLAND_NAV.radius,
    position: 'relative',
  },
  navModeLayer: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedItemsLayer: {
    paddingHorizontal: NATIVE_ISLAND_NAV.horizontalPadding,
  },
  dockItemsRow: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollDockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: 2,
  },
  navItem: {
    flex: 1,
    height: '100%',
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollDock: {
    flex: 1,
  },
  scrollDockContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  navItemScroll: {
    width: 72,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navItemPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
  navItemDisabled: {
    opacity: 0.5,
  },
  tabIconWrap: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
  },
  tabChip: {
    width: 'auto',
    maxWidth: '100%',
    minWidth: 50,
    height: 38,
    borderRadius: 9999,
    paddingHorizontal: 9,
    paddingVertical: 1,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    overflow: 'hidden',
  },
  tabChipCompact: {
    minWidth: 42,
    height: 42,
    paddingHorizontal: 2,
  },
  tabChipFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 9999,
  },
  activeIndicator: {
    position: 'absolute',
    left: 0,
    borderRadius: 9999,
    overflow: 'hidden',
  },
  tabEmoji: {
    textAlign: 'center',
  },
  tabAvatarFill: {
    width: '100%',
    height: '100%',
  },
  tabAvatar: {
    width: 22,
    height: 22,
    borderRadius: 6,
  },
  tabGlyphWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    minWidth: 0,
  },
  tabGlyphStack: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    minWidth: 0,
  },
  tabEmojiWrap: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabAruIconBox: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabAruIconActive: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabelBase: {
    textAlign: 'center',
    flexShrink: 1,
  },
  tabLabelWrap: {
    minHeight: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    width: '100%',
    paddingHorizontal: 2,
  },
  tabLabelActive: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    alignItems: 'center',
  },
  badgeWrap: {
    position: 'absolute',
    top: 6,
    right: 8,
  },
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
