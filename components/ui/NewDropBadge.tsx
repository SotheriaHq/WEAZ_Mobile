import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { trackMobileEvent } from '@/src/analytics/mobileAnalytics';
import { NEW_DROP_BADGE_RULE, getNewDropInfo } from '@/src/engagement/newDrop';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

type NewDropBadgeProps = {
  itemId: string;
  createdAt?: string | null;
  sourceScreen: string;
  feedPosition?: number;
  isActive?: boolean;
  style?: StyleProp<ViewStyle>;
};

const dismissedSessionItems = new Set<string>();

export function NewDropBadge({
  itemId,
  createdAt,
  sourceScreen,
  feedPosition,
  isActive = false,
  style,
}: NewDropBadgeProps) {
  const { theme } = useTheme();
  const trackedKeyRef = useRef<string | null>(null);
  const info = getNewDropInfo(createdAt);
  const [dismissed, setDismissed] = useState(() => dismissedSessionItems.has(itemId));
  const wasActiveRef = useRef(isActive);

  useEffect(() => {
    if (wasActiveRef.current && !isActive) {
      dismissedSessionItems.add(itemId);
      setDismissed(true);
    }
    wasActiveRef.current = isActive;
  }, [isActive, itemId]);

  useEffect(() => {
    if (!info.isNewDrop) return;
    const key = `${sourceScreen}:${itemId}:${NEW_DROP_BADGE_RULE}`;
    if (trackedKeyRef.current === key) return;
    trackedKeyRef.current = key;
    trackMobileEvent('new_drop_badge_seen', {
      sourceScreen,
      itemId,
      badgeRule: NEW_DROP_BADGE_RULE,
      ageHours: info.ageHours ?? undefined,
      feedPosition,
    });
  }, [feedPosition, info.ageHours, info.isNewDrop, itemId, sourceScreen]);

  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!info.isNewDrop || dismissed) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.08,
          duration: 400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 2000,
          useNativeDriver: true,
          isInteraction: false,
        }),
      ]),
      { iterations: 3 },
    );
    loop.start();
    return () => loop.stop();
  }, [info.isNewDrop, pulseAnim, dismissed]);

  if (!info.isNewDrop || dismissed) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.badge, { transform: [{ scale: pulseAnim }] }, style]}
    >
      <AppText
        variant="captionBold"
        tone="inverse"
        numberOfLines={1}
        style={styles.label}
      >
        NEW!
      </AppText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  label: {
    letterSpacing: 0.6,
    textShadowColor: tokens.colors.shadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});

export default NewDropBadge;
