/**
 * Tabs - Mobile
 * Top-level tab navigation with a gliding brand underline under the active
 * tab (sub-tab chip rows use the glass pill instead). The underline
 * initialises immediately on first layout (no flicker), then glides on
 * subsequent changes and follows page swipes on the UI thread.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, ScrollView, StyleSheet, View } from 'react-native';
import { QuickPressable } from '@/components/ui/QuickPressable';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/src/theme/ThemeProvider';
import { AruIcon } from '@/components/icons/AruIcon';
import { AppText } from '@/components/ui/AppText';
import { tokens } from '@/src/styles/tokens';

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

interface Tab {
  key: string;
  label: string;
  badge?: number;
  availability?: 'Open' | 'Closed' | 'Limited';
}

interface TabsProps {
  tabs: Tab[];
  activeTab: string;
  onTabChange: (key: string) => void;
  scrollable?: boolean;
  /**
   * Horizontal alignment of tabs in scrollable mode. Defaults to 'center'
   * (existing behavior). Use 'start' for left-aligned tabs (e.g. the Messages
   * inbox, where All / Unread / Orders should begin at the far left).
   * Ignored in non-scrollable (equal-width) mode.
   */
  align?: 'center' | 'start';
  swipeProgress?: SharedValue<number>;
}

// ─────────────────────────────────────────────────────────────
// TabItem Component
// ─────────────────────────────────────────────────────────────

interface TabItemProps {
  tab: Tab;
  tabIndex: number;
  activeTab: string;
  swipeProgress?: SharedValue<number>;
  handlePress: (key: string) => void;
  handleTabLayout: (key: string, x: number, width: number) => void;
  scrollable: boolean;
  theme: any;
}

function TabItem({ tab, tabIndex, activeTab, swipeProgress, handlePress, handleTabLayout, scrollable, theme }: TabItemProps) {
  const isActiveReact = tab.key === activeTab;

  const animatedLabelStyle = useAnimatedStyle(() => {
    let isActive = false;
    if (swipeProgress) {
      isActive = Math.round(swipeProgress.value) === tabIndex;
    } else {
      isActive = tab.key === activeTab;
    }

    return {
      fontFamily: isActive ? tokens.fontFamily.bold : tokens.fontFamily.semiBold,
      fontWeight: isActive ? '700' : '600',
      color: isActive ? (theme.colors.actionBrand ?? theme.colors.primary) : theme.colors.textSecondary,
    };
  }, [activeTab, swipeProgress, tab.key, tabIndex, theme]);

  // Acts while the finger is down, scroll-safe (see QuickPressable).
  return (
    <QuickPressable
      key={tab.key}
      onPress={() => handlePress(tab.key)}
      onLayout={(e: LayoutChangeEvent) => {
        const { x, width } = e.nativeEvent.layout;
        handleTabLayout(tab.key, x, width);
      }}
      style={({ pressed }) => [
        styles.tab,
        scrollable ? styles.tabScrollable : styles.tabFixed,
        pressed && { opacity: 0.7 },
      ]}
      accessibilityRole="tab"
      accessibilityLabel={tab.availability ? `${tab.label}, store ${tab.availability.toLowerCase()}` : tab.label}
      accessibilityState={{ selected: isActiveReact }}
    >
      <Animated.Text
        style={[
          styles.tabLabel,
          { fontSize: tokens.typography.meta.size, lineHeight: tokens.typography.meta.lineHeight },
          animatedLabelStyle,
        ]}
      >
        {tab.label}
      </Animated.Text>
      {tab.availability ? (
        <View importantForAccessibility="no" accessibilityElementsHidden>
          <AruIcon name={tab.availability === 'Open' ? 'store-open' : tab.availability === 'Closed' ? 'store-closed' : 'store-limited'} size={20} active />
        </View>
      ) : null}

      {typeof tab.badge === 'number' && tab.badge > 0 && (
        <View style={[styles.badge, { backgroundColor: theme.colors.actionBrand ?? theme.colors.primary }]}>
          <AppText variant="caption" tone="inverse" style={styles.badgeText}>
            {tab.badge > 99 ? '99+' : tab.badge}
          </AppText>
        </View>
      )}
    </QuickPressable>
  );
}

// ─────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────

/** The active underline spans this share of the tab, centred under the label. */
const UNDERLINE_WIDTH_RATIO = 0.5;

export function Tabs({ tabs, activeTab, onTabChange, scrollable = false, align = 'center', swipeProgress }: TabsProps) {
  const { theme } = useTheme();

  // Mutable ref stores each tab's measured position/width.
  // Using ref (not state) prevents layout-triggered re-renders.
  const tabLayouts = useRef<Record<string, { x: number; width: number }>>({});

  const underlineX = useSharedValue(-999);
  const underlineW = useSharedValue(0);
  const indicatorLayouts = useSharedValue<Array<{ x: number; width: number }>>([]);
  const initialised = useRef(false);

  const syncIndicatorLayouts = useCallback(() => {
    const next = tabs.map((tab) => tabLayouts.current[tab.key]);
    if (next.some((layout) => !layout)) return;
    indicatorLayouts.value = next as Array<{ x: number; width: number }>;
  }, [indicatorLayouts, tabs]);

  // Called when any tab is measured. If this is the active tab, snap or slide.
  const handleTabLayout = useCallback(
    (key: string, x: number, width: number) => {
      tabLayouts.current[key] = { x, width };
      syncIndicatorLayouts();

      if (key !== activeTab) return;

      if (!initialised.current) {
        // First paint: snap, no animation
        underlineX.value = x;
        underlineW.value = width;
        initialised.current = true;
      } else {
        underlineX.value = withTiming(x, { duration: 200, easing: Easing.out(Easing.cubic) });
        underlineW.value = withTiming(width, { duration: 200, easing: Easing.out(Easing.cubic) });
      }
    },
    [activeTab, syncIndicatorLayouts, underlineX, underlineW],
  );

  // Animate underline when the active tab key changes.
  const handlePress = useCallback(
    (key: string) => {
      onTabChange(key);
      const layout = tabLayouts.current[key];
      if (layout) {
        underlineX.value = withTiming(layout.x, { duration: 200, easing: Easing.out(Easing.cubic) });
        underlineW.value = withTiming(layout.width, { duration: 200, easing: Easing.out(Easing.cubic) });
      }
    },
    [onTabChange, underlineX, underlineW],
  );

  useEffect(() => {
    const layout = tabLayouts.current[activeTab];
    if (!layout) return;
    if (!initialised.current) {
      underlineX.value = layout.x;
      underlineW.value = layout.width;
      initialised.current = true;
      return;
    }
    underlineX.value = withTiming(layout.x, { duration: 200, easing: Easing.out(Easing.cubic) });
    underlineW.value = withTiming(layout.width, { duration: 200, easing: Easing.out(Easing.cubic) });
  }, [activeTab, underlineX, underlineW]);

  /*
    The active indicator is a brand underline under the active tab. Position
    and width stay on the UI thread (including the finger-driven swipe
    interpolation); the line is laid out once at the active tab's width
    (`pillBase`) and scaleX bridges any width difference mid-glide, so a swipe
    never re-lays-out the indicator per frame.
  */
  const [pillBase, setPillBase] = useState(0);
  const pillBaseSV = useSharedValue(0);
  useEffect(() => {
    const layout = tabLayouts.current[activeTab];
    if (layout && layout.width > 0 && layout.width !== pillBase) {
      setPillBase(layout.width);
      pillBaseSV.value = layout.width;
    }
  });

  const underlineStyle = useAnimatedStyle(() => {
    const swiping = swipeProgress && indicatorLayouts.value.length === tabs.length;
    const x = swiping
      ? interpolate(
          swipeProgress.value,
          indicatorLayouts.value.map((_, index) => index),
          indicatorLayouts.value.map((layout) => layout.x),
          Extrapolation.CLAMP,
        )
      : underlineX.value;
    const w = swiping
      ? interpolate(
          swipeProgress.value,
          indicatorLayouts.value.map((_, index) => index),
          indicatorLayouts.value.map((layout) => layout.width),
          Extrapolation.CLAMP,
        )
      : underlineW.value;
    // The underline is half the tab's width, centred under its label.
    const lineW = w * UNDERLINE_WIDTH_RATIO;
    const base = pillBaseSV.value > 0 ? pillBaseSV.value * UNDERLINE_WIDTH_RATIO : Math.max(lineW, 1);
    return {
      opacity: w > 0 ? 1 : 0,
      width: base,
      transform: [{ translateX: x + (w - base) / 2 }, { scaleX: lineW > 0 ? lineW / base : 1 }],
    };
  });

  const TabContainer = scrollable ? ScrollView : View;
  const containerProps: any = scrollable
    ? {
        horizontal: true,
        showsHorizontalScrollIndicator: false,
        contentContainerStyle: [
          styles.scrollContent,
          align === 'start' ? styles.scrollContentStart : null,
        ],
      }
    : { style: styles.tabsContainer };

  return (
    <View style={[styles.container, { borderBottomColor: theme.colors.borderDefault ?? theme.colors.border }]}>
      {/* Gliding brand underline under the active tab (owner, 16 Nov 2026: top
          tabs use a bottom indicator; only sub-tab chips use the glass pill). */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.activeUnderline,
          { backgroundColor: theme.colors.actionBrand ?? theme.colors.primary },
          underlineStyle,
        ]}
      />
      <TabContainer {...containerProps}>
        {tabs.map((tab, index) => (
          <TabItem
            key={tab.key}
            tab={tab}
            tabIndex={index}
            activeTab={activeTab}
            swipeProgress={swipeProgress}
            handlePress={handlePress}
            handleTabLayout={handleTabLayout}
            scrollable={scrollable}
            theme={theme}
          />
        ))}
      </TabContainer>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    borderBottomWidth: 0,
  },
  tabsContainer: {
    flexDirection: 'row',
  },
  scrollContent: {
    flexGrow: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.xs,
  },
  // Left-aligned scrollable tabs (Messages inbox): start at the far left with no
  // centering flex-grow, so the underline measures/aligns from the first tab.
  scrollContentStart: {
    flexGrow: 0,
    justifyContent: 'flex-start',
    paddingHorizontal: 0,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: tokens.spacing.md,
    gap: tokens.spacing.xs,
  },
  // Equal-width when inside a non-scrollable container
  tabFixed: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.md,
  },
  // Auto-width in scrollable mode
  tabScrollable: {
    paddingHorizontal: tokens.spacing.lg,
  },
  tabLabel: {
    textAlign: 'center',
  },
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    letterSpacing: 0.1,
  },
  activeUnderline: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    height: 3,
    borderRadius: tokens.radius.full,
  },
});

export default Tabs;
