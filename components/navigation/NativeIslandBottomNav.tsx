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
// Direct, not via `navPerf`: that facade reaches wiezPerf through
// `navPerfBridge` and deals only in named T-spine stages. The pre-handler queue
// is not a stage — it is the gap before the first one — so routing it through
// the bridge would mean teaching the stage vocabulary a non-stage.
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

/**
 * Movement past this is a scroll, not a tap.
 *
 * Android's scaled touch slop is 8dp, and that is where the dock's ScrollView
 * starts scrolling. A tap allowed to travel further than the scroll would open
 * a chip the row had already moved away from.
 */
const TAP_SLOP_PX = 8;

/**
 * The scrolling dock opens a chip while the finger is still down — once it
 * has rested this long within `SCROLL_DOCK_HOLD_SLOP_PX`. Both are judged on
 * the UI thread from raw touch positions (`useLongPressGesture`).
 *
 * The previous test (60ms within 3px) ran on the JS thread: a `setTimeout`
 * against `onTouchMove` events. Those are separate queues, so on a busy JS
 * thread the timer could run before the moves that should have cancelled it
 * were delivered — a light press that turned into a swipe opened the chip it
 * started on, and the pill jumped with it (2026-10-21 report). 60ms was also
 * shorter than the rest a finger takes on contact before it drags. 110ms sits
 * just past Android's own TAP_TIMEOUT (100ms), the time a scroll container
 * waits before it will even show a child as pressed.
 *
 * Releasing first still opens the chip at once (the competing tap).
 */
const SCROLL_DOCK_HOLD_MS = 110;
const SCROLL_DOCK_HOLD_SLOP_PX = 4;

/** Press-in and press both fire for one tap. Ignore the second. */
const COMMIT_DEDUPE_MS = 400;
/*
  No transition between chip states (owner, 30 Nov 2026: the island animation
  "seem to make it shaky and weird when the user presses on link. if we cannot
  improve the ease, let remove the animation alll together").

  The chip used to ease every state over 170ms while the droplet glided over
  240ms with a slight overshoot, and both chips scaled their glyph and label at
  the same time: four motions on two chips for one press, which read as a
  wobble rather than a selection. Every state now lands on the first UI-thread
  frame after touch-down, from the same shared value as before, so the press
  is acknowledged at once and nothing moves after it.
*/

/**
 * The selected glyph, slightly larger than its neighbours.
 *
 * 1.09 is the brief's "obvious but not too obvious" measured against the chip:
 * below about 1.05 it reads as a rendering inconsistency rather than a choice,
 * and past roughly 1.12 the emoji meets the pill's edge at this chip height.
 * Applied as a transform, so it changes no layout box — see `glyphStyle`.
 */
const ACTIVE_GLYPH_SCALE = 1.09;
/** The active label grows with its emoji, slightly less (it nearly fills the chip). */
const ACTIVE_LABEL_SCALE = 1.06;

export type NativeIslandNavItem = {
  key: string;
  label: string;
  emoji: string;
  /** Canonical ARU icon key when the island item uses custom vector artwork. */
  icon?: AruIconLookupName;
  // When set (e.g. the signed-in user's resolved profile photo for the "Me"
  // item), the island renders this image as a rounded-square glyph instead of
  // the emoji/icon. Falls back to `icon` or `emoji` when null/undefined.
  avatarUri?: string | null;
  active?: boolean;
  disabled?: boolean;
  badge?: number;
  navFlow?: string;
  targetRoute?: string | null;
  /** Optional Expo Router params (e.g. Studio WebView `routeKey`). */
  targetParams?: Record<string, string>;
};

type NativeIslandBottomNavProps = {
  items: NativeIslandNavItem[];
  onSelect: (item: NativeIslandNavItem) => void;
  onPressIn?: (item: NativeIslandNavItem) => void;
  /**
   * Off screen but still mounted.
   *
   * Unmounting cost a full remount on the way back: every chip with its four
   * animated styles, shared-value worklets and text nodes. The 2026-10-18
   * capture had that remount at `Island:self=238ms` and `1781ms` on leaving
   * a Studio product editor (a focused flow that hides the dock). Hidden is
   * `display: none` — no layout, no paint, no touches — and nothing to rebuild.
   */
  hidden?: boolean;
  /**
   * Android: the `WiezLiquidGlassBackdrop` behind the island. When set the
   * island refracts it with the Strong Lens; leave it null over video
   * (SurfaceView), WebView or anything a RenderNode capture cannot record.
   * A hidden island is `display: none`, so it never captures.
   */
  lensTarget?: React.RefObject<View | null> | null;
  pageBackdropBlurred?: boolean;
  pageBackdropRefracts?: boolean;
};

/*
  Memoized. The dock renders three times per tab press (press, pathname,
  confirmation), and the device capture had `Island` at 25-96ms self on each —
  every one of those re-rendered all six chips with their animated styles,
  AppText nodes and avatar image, though only the chip leaving and the chip
  arriving change `focused`. Every prop is a primitive or the stable
  `selectedRouteKey` shared value, so the default shallow compare is exact.
*/
function isMessagingTab(key: string) {
  return key === 'inbox' || key === 'messages';
}

function tabAccessibilityLabel(item: NativeIslandNavItem) {
  return isMessagingTab(item.key) && typeof item.badge === 'number' && item.badge > 0
    ? `${item.label}, ${item.badge} unread`
    : item.label;
}

export const NativeIslandTabIcon = React.memo(function NativeIslandTabIcon({
  label,
  emoji,
  icon,
  avatarUri,
  badge,
  inlineUnread = false,
  compact,
  itemKey,
  selectedRouteKey,
  showPill = true,
}: {
  label: string;
  emoji: string;
  icon?: AruIconLookupName;
  avatarUri?: string | null;
  badge?: number;
  inlineUnread?: boolean;
  compact?: boolean;
  /**
   * Per-chip crossfading fill. The docks pass `false`: one shared
   * `IslandActiveIndicator` moves between chips instead of each chip fading.
   */
  showPill?: boolean;
  itemKey?: string;
  selectedRouteKey: SharedValue<string | null>;
}) {
  const { theme } = useTheme();
  const lensHalo = React.useContext(IslandLensHaloContext);
  // The chip must stay structurally IDENTICAL whether focused or not — only
  // colors change. On Android, toggling `borderWidth`, `shadow*` props, or
  // `fontSize` on the chip whose `focused` flips true->false re-clips the view
  // (it has overflow:hidden) and momentarily blanks its glyph — that is the
  // "link disappears when navigating" bug. So: border width is always present
  // (transparent when inactive), no dynamic shadow, and a constant emoji size.
  /*
    The active chip is frosted glass. No ring.

    It previously needed one. The fill was `navActiveSurface`, which is opaque,
    so the selected chip covered the island's blur and sat on the glass as a
    flat lozenge — and a flat lozenge over an arbitrary photograph has no shape,
    which is why an edge had to be drawn around it to look deliberate.

    A translucent fill removes the cause instead of outlining it. The island's
    blur reads THROUGH the chip, so it looks like a thicker piece of the same
    glass, and a piece of glass does not need a border to have an edge — the
    density change is the edge. `navActiveGlass` carries the alpha per theme;
    see its note in `tokens.ts`.

    The border is gone from the box entirely rather than made transparent. That
    is still safe under the Android rule above: the rule is that the box must
    not CHANGE on focus, and a border that no longer exists in either state
    cannot change. Removing it also returns 2dp of inner height, which is what
    pays for the glyph scale below.

  */
  const activeGlass = theme.colors.navActiveGlass;
  const pillStyle = useAnimatedStyle(() => {
    const isActive = selectedRouteKey.value === itemKey;
    return {
      backgroundColor: activeGlass,
      opacity: isActive ? 1 : 0,
    };
  }, [activeGlass, itemKey, selectedRouteKey]);

  const inactiveGlyphOpacity = avatarUri ? 0.82 : icon ? 1 : 0.76;
  /*
    The selected glyph is slightly larger. `transform`, never `fontSize`.

    `fontSize` would re-measure the text node and reflow the stack inside a
    chip with `overflow: hidden` — the exact thing that blanks the glyph on
    Android, per the note at the top of this component. A transform is applied
    at paint and changes no layout box at all, so the chip's geometry is as
    constant as it was before.

    `ACTIVE_GLYPH_SCALE` is 1.09 because the brief is "obvious but not too
    obvious": at 1.05 it reads as a rendering artefact next to the other chips,
    and much past 1.12 it clips against the pill at this chip height.
  */
  const glyphStyle = useAnimatedStyle(() => {
    const isActive = selectedRouteKey.value === itemKey;
    return {
      opacity: isActive ? 1 : inactiveGlyphOpacity,
      transform: [{ scale: isActive ? ACTIVE_GLYPH_SCALE : 1 }],
    };
  }, [inactiveGlyphOpacity, itemKey, selectedRouteKey]);

  const activeLabelStyle = useAnimatedStyle(() => {
    const isActive = selectedRouteKey.value === itemKey;
    return { opacity: isActive ? 1 : 0 };
  }, [itemKey, selectedRouteKey]);

  const inactiveLabelStyle = useAnimatedStyle(() => {
    const isActive = selectedRouteKey.value === itemKey;
    return { opacity: isActive ? 0 : 1 };
  }, [itemKey, selectedRouteKey]);

  /*
    The active route's label grows a little with its emoji, so the pair reads
    as "lifted" inside the glass droplet. Transform only (no layout), and a
    touch less than the glyph because the label nearly fills the chip.
  */
  const labelScaleStyle = useAnimatedStyle(() => {
    const isActive = selectedRouteKey.value === itemKey;
    return { transform: [{ scale: isActive ? ACTIVE_LABEL_SCALE : 1 }] };
  }, [itemKey, selectedRouteKey]);

  // Static now: the chip's box never changes, and the only animated thing
  // inside it is the frosted fill below.
  const chipStyle = [styles.tabChip, compact && styles.tabChipCompact, inlineUnread && styles.tabChipWithUnread];
  const iconSize = inlineUnread && compact ? 18 : 20;

  const glyph = (
    <Animated.View style={[styles.tabEmojiWrap, glyphStyle]}>
      {avatarUri ? (
        <StableImage
          uri={avatarUri}
          resizeMode="cover"
          containerStyle={styles.tabAvatar}
          imageStyle={styles.tabAvatarFill}
        />
      ) : icon ? (
        <View style={[styles.tabAruIconBox, inlineUnread && compact && styles.tabAruIconBoxCompact]}>
          <Animated.View style={inactiveLabelStyle}>
            <AruIcon name={icon} size={iconSize} active={false} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.tabAruIconActive, activeLabelStyle]}>
            <AruIcon name={icon} size={iconSize} active />
          </Animated.View>
        </View>
      ) : (
        <AppText variant="title" style={styles.tabEmoji}>
          {emoji}
        </AppText>
      )}
    </Animated.View>
  );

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
            {inlineUnread ? (
              <View style={styles.tabUnreadRow}>
                {glyph}
                <View
                  testID="island-inline-unread-count"
                  style={styles.tabUnreadSlot}
                  pointerEvents="none"
                  accessible={false}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  {typeof badge === 'number' && badge > 0 ? (
                    <AppText variant="badgeLabel" tone="primary" maxFontSizeMultiplier={1.1} style={[styles.tabUnreadCount, lensHalo]}>
                      {badge > 99 ? '99+' : badge}
                    </AppText>
                  ) : null}
                </View>
              </View>
            ) : glyph}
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
                testID="island-active-label"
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
        {!inlineUnread && typeof badge === 'number' && badge > 0 ? (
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
  /** Measures one dock button against the dock layer for the gliding indicator. */
  measure: (key: string, node: View | null) => void;
};

/** The indicator droplet's frame in its dock layer's coordinates. */
type ChipFrame = { x: number; y: number; w: number; h: number };


/**
 * The droplet wraps the whole tab (emoji AND label), centred in its cell:
 * inset from the cell sides and capped in height, so a long label such as
 * "Runway" sits inside the glass instead of running off its edge.
 */
const INDICATOR_INSET_X = 4;
const INDICATOR_MAX_HEIGHT = 48;

/**
 * Stable measuring hook for one dock button (memo-friendly).
 *
 * Why `measureLayout` and not `onLayout` coordinates: Gesture Handler v3 wraps
 * every `GestureDetector` child in a `display: 'contents'` host view, so a dock
 * button's `onLayout` x/y are relative to that wrapper (about 0 for every
 * button), not to the dock. Every tab then resolved to the first slot and the
 * droplet sat on Runway whichever tab was active. `measureLayout` composes the
 * real mounted frames up to the dock layer, wrapper or not.
 */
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
  selectedRouteKey,
  settledKey,
}: {
  frames: SharedValue<Record<string, ChipFrame>>;
  /** Bumped when a frame is measured, so the glass re-sizes to the settled chip. */
  framesTick: number;
  getFrame: (key: string) => ChipFrame | undefined;
  selectedRouteKey: SharedValue<string | null>;
  settledKey: string | null;
}) {
  const { theme, scheme } = useTheme();
  const glass = glassRoleProps('brandSoft', theme.colors, scheme);
  // Crisp glass geometry at the settled chip's exact size (JS, once per change).
  const settledFrame = settledKey ? getFrame(settledKey) : undefined;
  void framesTick;
  const glassW = settledFrame?.w ?? 0;
  const glassH = settledFrame?.h ?? 0;
  const baseWidth = useSharedValue(glassW);
  React.useLayoutEffect(() => {
    if (glassW > 0) baseWidth.value = glassW;
  }, [glassW, baseWidth]);

  const indicatorStyle = useAnimatedStyle(() => {
    const key = selectedRouteKey.value;
    const frame = key ? frames.value[key] : undefined;
    if (!frame) return { opacity: 0 };
    const base = baseWidth.value > 0 ? baseWidth.value : Math.max(frame.w, 1);
    return {
      opacity: 1,
      top: frame.y,
      height: frame.h,
      width: base,
      transform: [
        { translateX: frame.x + (frame.w - base) / 2 },
        { scaleX: frame.w > 0 ? frame.w / base : 1 },
      ],
    };
  });

  return (
    <Animated.View testID="island-active-indicator" pointerEvents="none" style={[styles.activeIndicator, indicatorStyle]}>
      {glassW > 0 && glassH > 0 ? (
        // Plain Strong Lens glass behind the labels (no refraction of the tab):
        // the active route reads from the glass plus its lifted emoji/label.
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

/**
 * One button of the fixed (non-scrolling) dock, memoized on what it SHOWS.
 *
 * The dock re-rendered all six buttons — Pressable, style callback, icon —
 * twice per tap, at 40-190ms self on the A17 (2026-10-17 capture). The shell
 * rebuilds `items` on every route change, so object identity always differs;
 * this compares the fields that actually draw or route, and reads the press
 * handlers through a stable ref. A tap now re-renders the button losing focus
 * and the one gaining it.
 */
const FixedDockButton = React.memo(
  function FixedDockButton({
    item,
    focused,
    compact,
    selectedRouteKey,
    handlersRef,
  }: {
    item: NativeIslandNavItem;
    focused: boolean;
    compact: boolean;
    selectedRouteKey: SharedValue<string | null>;
    handlersRef: React.MutableRefObject<DockHandlers>;
  }) {
    const itemKey = item.key;
    const disabled = Boolean(item.disabled);
    // The JavaScript half of a touch: route. Runs once the JS thread is free.
    const routeFromTouchDown = React.useCallback(() => {
      handlersRef.current.pressIn(item);
    }, [handlersRef, item]);
    const tap = useTapGesture({
      enabled: !disabled,
      onBegin: () => {
        'worklet';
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
          accessibilityLabel={tabAccessibilityLabel(item)}
          disabled={item.disabled}
          // Release and accessibility activation. A finger already routed on
          // touch-down above; `commitSelection` drops this repeat.
          onPress={disabled ? undefined : () => handlersRef.current.press(item)}
          onLayout={onItemLayout}
          // No `android_ripple` — a bounded ripple paints a rectangle across a pill chip.
          style={({ pressed }) => [styles.navItem, item.disabled && styles.navItemDisabled, pressed && styles.navItemPressed]}
        >
          <NativeIslandTabIcon
            label={item.label}
            emoji={item.emoji}
            icon={item.icon}
            avatarUri={item.avatarUri}
            itemKey={item.disabled ? undefined : item.key}
            selectedRouteKey={selectedRouteKey}
            badge={item.badge}
            inlineUnread={isMessagingTab(item.key)}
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
    prev.selectedRouteKey === next.selectedRouteKey &&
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

// Frosted-glass chrome. Extracted and memoized so it does NOT re-render when the
// active tab changes on navigation.
//
// PERFORMANCE: the Android `experimentalBlurMethod="dimezisBlurView"` blur is a
// LIVE blur — it re-samples whatever screen content sits behind the island every
// frame. During a tab switch the content behind the island is changing, so the
// GPU is busy re-compositing that blur at the exact moment the destination screen
// is trying to paint. On slow/old Android devices that GPU contention is a major
// cause of the "screen appears late after I tap" lag. iOS blur is GPU-accelerated
// by the OS and cheap, so we keep the real frosted look there. On Android we drop
// the live blur and use a slightly more opaque solid fill that reads as the same
// frosted bar but costs the GPU nothing per frame. The floating island shape,
// shadow and milky tint are unchanged on both platforms.
const USE_LIVE_BLUR = Platform.OS === 'ios';

/** Label halo while the island refracts (null on the lightweight fallback and iOS). */
const IslandLensHaloContext = React.createContext<TextStyle | null>(null);

const IslandGlass = React.memo(function IslandGlass({
  scheme,
  theme,
  islandWidth,
  lensTarget,
  pageBackdropBlurred,
  pageBackdropRefracts,
}: {
  scheme: ReturnType<typeof useTheme>['scheme'];
  theme: ReturnType<typeof useTheme>['theme'];
  islandWidth: number;
  /** Backdrop behind the island; null keeps the lightweight fallback. */
  lensTarget: React.RefObject<View | null> | null;
  pageBackdropBlurred: boolean;
  pageBackdropRefracts: boolean;
}) {
  // iOS retains live UIBlurView glass with the approved translucent tint.
  // Android refracts the screen behind it with the Strong Lens (enhanced mode)
  // whenever the layout provides a backdrop target. WiezLiquidGlass itself
  // degrades to lightweight on API < 31, missing targets or no native module,
  // and `fallbackTintAlpha` keeps labels legible there (no blur on Android).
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
            // Strong intensity so the island reads as bold frosted glass (iOS only).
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
      ) : pageBackdropRefracts && !lensTarget ? null : pageBackdropBlurred && !lensTarget ? (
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

/*
  A hidden dock does not re-render.

  The shell keeps both docks (shopper and Studio) mounted and rebuilds their
  `items` on every route change. The dock that is off screen has nothing to
  show for it, so its renders are skipped until it is shown again, when it
  renders once with whatever is current.
*/
export const NativeIslandBottomNav = React.memo(
  NativeIslandBottomNavImpl,
  (prev, next) =>
    prev.hidden === true && next.hidden === true
      ? true
      : prev.items === next.items &&
        prev.onSelect === next.onSelect &&
        prev.onPressIn === next.onPressIn &&
        prev.hidden === next.hidden &&
        prev.lensTarget === next.lensTarget &&
        prev.pageBackdropBlurred === next.pageBackdropBlurred &&
        prev.pageBackdropRefracts === next.pageBackdropRefracts,
);

function NativeIslandBottomNavImpl({
  items,
  onSelect,
  onPressIn,
  hidden = false,
  lensTarget = null,
  pageBackdropBlurred = false,
  pageBackdropRefracts = false,
}: NativeIslandBottomNavProps) {
  useCommitCost('Island');
  const { scheme, theme } = useTheme();
  const activeLensTarget = !USE_LIVE_BLUR && !hidden ? lensTarget : null;
  const lensHalo = activeLensTarget || pageBackdropRefracts
    ? scheme === 'dark'
      ? tokens.liquidGlass.lensLegibility.dark
      : tokens.liquidGlass.lensLegibility.light
    : null;
  const { windowWidth, islandLayout } = useScreenChrome();
  const { bottomOffset, sideOffset, islandWidth } = islandLayout;
  // Studio docks have 9 chips — do not compress them into flex:1 slots.
  // Scroll horizontally with a fixed min width so spacing matches the main
  // 5-item dock instead of "crammed into the bar".
  //
  // The line is at SIX, not five. The shopper island is six with Charts, and
  // at `> 5` it tipped into the scrolling dock, which on a phone pushes "Me"
  // past the edge — the one tab you must never have to swipe to find. The
  // compact fixed layout below already existed for exactly six items (see the
  // `items.length >= 6` branch) and was simply unreachable.
  const scrollableDock = items.length > 6;
  const compact = !scrollableDock && (items.length >= 6 || windowWidth < 380);
  // The dock has exactly one selection authority: the visible route supplied
  // by the shell. Every visual layer reads the same UI-thread key. Gestures
  // request a route; they must never paint a different route as selected.
  const settledKey = hidden ? null : items.find((item) => item.active && !item.disabled)?.key ?? null;
  const selectedRouteKey = useSharedValue<string | null>(settledKey);
  React.useLayoutEffect(() => {
    selectedRouteKey.value = settledKey;
  }, [selectedRouteKey, settledKey]);
  const lastCommitRef = React.useRef<{ key: string; at: number } | null>(null);
  const settledNavFlow = items.find((candidate) => candidate.key === settledKey)?.navFlow;
  React.useEffect(() => {
    if (settledKey && settledNavFlow) navPerf.activeIndicatorVisible(settledNavFlow);
  }, [settledKey, settledNavFlow]);

  const recordPress = React.useCallback((item: NativeIslandNavItem) => {
    const navFlow = item.navFlow ?? item.key;
    const targetRoute = item.targetRoute ?? undefined;
    navPerf.tapPressIn(navFlow, { target: targetRoute });
    navPerf.tap(navFlow);
    navPerf.pressedFeedbackVisible(navFlow);
    navPerf.activeIndicatorIntent(navFlow);
  }, []);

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
      recordPress(item);
      perfRecordTouchQueue(queuedMs);
      measurePressHandler(() => {
        commitSelection(item);
      });
    },
    [commitSelection, recordPress],
  );

  const handleFixedPress = React.useCallback(
    (item: NativeIslandNavItem) => {
      // Accessibility activate does not go through press-in. A finger tap
      // already committed in press-in; the dedupe ignores this second call.
      commitSelection(item);
    },
    [commitSelection],
  );

  // Latest press handlers behind a stable ref, so the memoized dock buttons
  // do not re-render every time the shell hands down new callbacks (it does on
  // every route change) — only a button whose own fields changed. Both docks
  // share it: each decides on the UI thread WHEN a touch is a press, and both
  // route the same way once it is.
  /*
    Droplet frames for the gliding indicator, in the dock layer's coordinates.
    Each dock button is measured against the layer (see `useDockMeasure` for
    why `onLayout` offsets cannot be used), and the droplet is the button's
    cell inset and centred, so it always wraps the emoji and the label. The UI
    thread reads `chipFrames`; the JS copy sizes the indicator's glass.
  */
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
        // An unmounted button (items changed) has nothing to measure.
        delete itemNodesRef.current[key];
      }
    },
    [scrollableDock, storeDropletFrame],
  );
  // The layer itself moved or resized (rotation, safe area, item count): every
  // button keeps its own layout box, so re-measure them all against it.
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

  if (items.length === 0) {
    return null;
  }

  const activeIndicator = (
    <IslandActiveIndicator
      frames={chipFrames}
      framesTick={chipFramesTick}
      getFrame={getChipFrame}
      selectedRouteKey={selectedRouteKey}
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
          selectedRouteKey={selectedRouteKey}
          handlersRef={dockHandlersRef}
        />
      ));

  // The island is permanently fixed and fully expanded — there is no collapse
  // state. A previous design collapsed the bar to a pill (and reset that pill on
  // every route change), which made the nav links visually disappear when
  // navigating between screens. Keeping it static also removes the JS-thread
  // width/opacity animations that competed with the navigation transition.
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
            // Android outline elevation paints a grey shadow polygon behind translucent/refracting
            // glass containers (matching WiezLiquidGlass androidNoShadowArtifact).
            elevation: Platform.OS === 'android' ? 0 : 20,
          },
        ]}
      >
        <IslandGlass
          scheme={scheme}
          theme={theme}
          islandWidth={islandWidth}
          lensTarget={activeLensTarget}
          pageBackdropBlurred={pageBackdropBlurred}
          pageBackdropRefracts={pageBackdropRefracts}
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
                      selectedRouteKey={selectedRouteKey}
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

/** One chip of the scrolling (Studio) dock, memoized like `FixedDockButton`. */
const ScrollDockButton = React.memo(
  function ScrollDockButton({
    item,
    focused,
    selectedRouteKey,
    handlersRef,
  }: {
    item: NativeIslandNavItem;
    focused: boolean;
    selectedRouteKey: SharedValue<string | null>;
    handlersRef: React.MutableRefObject<DockHandlers>;
  }) {
    const itemKey = item.key;
    const disabled = Boolean(item.disabled);
    const routeFromGesture = React.useCallback(() => {
      handlersRef.current.pressIn(item);
    }, [handlersRef, item]);
    /*
      Tap or swipe, decided on the UI thread from raw touch positions.

      This chip sits in a horizontal ScrollView, so unlike the fixed dock it
      cannot route on touch-down: a touch here may be the start of a swipe.
      Two recognisers race, and the first to succeed routes:

      - hold: still within SCROLL_DOCK_HOLD_SLOP_PX for SCROLL_DOCK_HOLD_MS,
        so the chip opens while the finger is still down;
      - tap: released within TAP_SLOP_PX, for a press quicker than the hold.

      A finger that drifts fails both and the row just scrolls. A successful
      gesture requests a route; the selected visible route alone paints the pill.
    */
    const hold = useLongPressGesture({
      enabled: !disabled,
      minDuration: SCROLL_DOCK_HOLD_MS,
      maxDistance: SCROLL_DOCK_HOLD_SLOP_PX,
      onActivate: () => {
        'worklet';
        scheduleOnRN(routeFromGesture);
      },
    });
    const tap = useTapGesture({
      enabled: !disabled,
      maxDistance: TAP_SLOP_PX,
      onActivate: () => {
        'worklet';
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
          accessibilityLabel={tabAccessibilityLabel(item)}
          disabled={item.disabled}
          // Accessibility activation. A finger already routed through the
          // gestures above; `commitSelection` drops this repeat.
          onPress={disabled ? undefined : () => handlersRef.current.press(item)}
          onLayout={onItemLayout}
          /**
           * No `android_ripple`. A bounded ripple fills the PRESSABLE, and the
           * pressable is a full-height flex column — so it painted a rectangle
           * across a pill-shaped chip. `borderless` would not fix it either:
           * that spills a circle past the dock's rounded edge.
           */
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
            itemKey={item.disabled ? undefined : item.key}
            selectedRouteKey={selectedRouteKey}
            badge={item.badge}
            inlineUnread={isMessagingTab(item.key)}
            compact={false}
            showPill={false}
          />
        </Pressable>
      </GestureDetector>
    );
  },
  (prev, next) =>
    prev.focused === next.focused &&
    prev.selectedRouteKey === next.selectedRouteKey &&
    prev.handlersRef === next.handlersRef &&
    sameDockItem(prev.item, next.item),
);

/** The fields of a dock item that draw or route. */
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
    // overflow: 'hidden' intentionally absent — elevation + overflow:hidden on the
    // same animated view causes Android to drop child layers. navItems handles clipping.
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
    /**
     * Clip to the island's SHAPE, not to its bounding box.
     *
     * `navWrap` draws the pill (radius 28 on a 56pt bar, so both ends are full
     * semicircles) but deliberately carries no `overflow: hidden` — pairing it
     * with elevation makes Android drop child layers. Clipping was therefore
     * delegated here, and this view had no radius, so it clipped to a
     * RECTANGLE: every scrolling chip was free to render across the curved ends
     * where the island's own background had already stopped. That is the
     * "icons overflow outside the borders of the island" report — the links
     * were not inside the bar, they were painted over the gap beside it.
     *
     * This view is `flex: 1` inside a fixed-height `navWrap`, so the same
     * radius reproduces the pill exactly.
     */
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
  /** The fixed dock's button row, laid over the droplet. */
  dockItemsRow: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** The scrolling dock's measured row (droplet + chips share its coordinates). */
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
    /**
     * Enough inset to clear the pill's curved ends.
     *
     * The shared `horizontalPadding` is 4, which is right for the fixed dock
     * where `flex: 1` items are distributed and nothing sits hard against the
     * edge. A SCROLLING dock is different: its first and last chips travel all
     * the way to the content edge, and on a 56pt bar with a 28pt radius the arc
     * reaches about 8pt inward at the top and bottom of a chip's glyph box. At
     * 4pt those chips were landing inside the curve — so once the clip is
     * correct they would be sliced by it instead of spilling past it. 12pt
     * keeps the whole chip in the straight section of the pill.
     */
    paddingHorizontal: 12,
  },
  // Fixed chip width so Studio's 9 items keep the same breathing room as the
  // main 5-item dock; the bar scrolls instead of squashing labels.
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
    // No border in either state. The active chip is frosted glass now, and a
    // density change is its own edge — see the note on `pillStyle`. Dropping it
    // also returns the 2dp of inner height that the active glyph's scale uses.
    // Was 5. The pill hugged the cell instead of its contents, so the tint ran
    // edge to edge and the label had nowhere to breathe.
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
  tabChipWithUnread: {
    paddingHorizontal: 0,
  },
  tabUnreadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  tabUnreadSlot: {
    width: 27,
    flexShrink: 0,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  tabUnreadCount: {
    fontVariant: ['tabular-nums'],
  },
  tabAruIconBoxCompact: {
    width: 18,
  },
  // The frosted pane. Absolutely filled so it is outside the glyph stack's
  // layout entirely, and radius-matched to the chip so the crossfade is clipped
  // to the pill rather than showing its square corners.
  tabChipFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 9999,
  },
  // The shared gliding indicator. Positioned from the left edge of the dock
  // layer; `IslandActiveIndicator` animates translateX/scaleX/top/height.
  activeIndicator: {
    position: 'absolute',
    left: 0,
    borderRadius: 9999,
    overflow: 'hidden',
  },
  tabEmoji: {
    textAlign: 'center',
  },
  // Rule 6: avatars are rounded-square, never circles.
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
  // One style for both states. The active/inactive pair differed only in
  // opacity, which is now driven on the UI thread by `labelStyle` so the label
  // brightens on the same frame as the pill instead of on React's commit.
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
  // Badge sits just outside the top-right of the chip but within the island's safe area.
  // top: 6, right: 8 keeps it safely inside the navWrap's borderRadius: 28 corner arc.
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
