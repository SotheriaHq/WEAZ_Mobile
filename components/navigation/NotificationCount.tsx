import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui/AppText';

export function notificationCountLabel(label: string, count?: number) {
  return count && count > 0 ? `${label}, ${count} unread` : label;
}

export function NotificationCount({ count = 0, inverse = false }: { count?: number; inverse?: boolean }) {
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.slot}>
      {count > 0 ? (
        <AppText variant="badgeLabel" tone={inverse ? "inverse" : "default"} style={styles.count}>
          {count > 99 ? '99+' : count}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { width: 30, flexShrink: 0, alignItems: 'flex-start', justifyContent: 'center' },
  count: { fontVariant: ['tabular-nums'] },
});
