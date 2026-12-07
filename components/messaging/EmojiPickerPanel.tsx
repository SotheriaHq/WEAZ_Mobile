import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { AppText } from '@/components/ui/AppText';
import { Input } from '@/components/ui/Input';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import {
  ALL_EMOJIS,
  EMOJI_GROUPS,
  MAX_RECENT_EMOJIS,
  RECENT_EMOJIS_STORAGE_KEY,
  searchEmojis,
} from '@/src/features/messaging/emojiCatalog';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

const COLUMNS = 8;

const FALLBACK_PANEL_HEIGHT = 280;
const MIN_PANEL_HEIGHT = 220;
const MAX_PANEL_HEIGHT = 380;

async function readRecents(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(RECENT_EMOJIS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === 'string').slice(0, MAX_RECENT_EMOJIS);
  } catch {
    return [];
  }
}

async function writeRecents(emojis: string[]) {
  try {
    await AsyncStorage.setItem(RECENT_EMOJIS_STORAGE_KEY, JSON.stringify(emojis));
  } catch {
    /* see readRecents */
  }
}

const EmojiCell = memo(function EmojiCell({
  emoji,
  size,
  onPress,
}: {
  emoji: string;
  size: number;
  onPress: (emoji: string) => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePress = useCallback(() => {
    scale.stopAnimation();
    scale.setValue(0.82);
    Animated.spring(scale, {
      toValue: 1,
      friction: 4,
      tension: 220,
      useNativeDriver: true,
      isInteraction: false,
    }).start();
    onPress(emoji);
  }, [emoji, onPress, scale]);

  return (
    <Pressable
      onPress={handlePress}
      style={[styles.cell, { width: size, height: size }]}
      accessibilityRole="button"
      accessibilityLabel={`Insert ${emoji}`}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <AppText variant="title">{emoji}</AppText>
      </Animated.View>
    </Pressable>
  );
});

export function EmojiPickerPanel({
  visible,
  keyboardHeight,
  width,
  onSelect,
}: {
  visible: boolean;
  keyboardHeight?: number;
  width: number;
  onSelect: (emoji: string) => void;
}) {
  const { theme } = useTheme();
  const [activeGroup, setActiveGroup] = useState(EMOJI_GROUPS[0].key);
  const [query, setQuery] = useState('');
  const [recents, setRecents] = useState<string[]>([]);
  const revealAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;
    void readRecents().then((stored) => {
      if (active) setRecents(stored);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    Animated.timing(revealAnim, {
      toValue: visible ? 1 : 0,
      duration: visible ? 160 : 120,
      useNativeDriver: true,
      isInteraction: false,
    }).start();
  }, [revealAnim, visible]);

  const panelHeight = useMemo(() => {
    const measured = keyboardHeight && keyboardHeight > 0 ? keyboardHeight : FALLBACK_PANEL_HEIGHT;
    return Math.min(MAX_PANEL_HEIGHT, Math.max(MIN_PANEL_HEIGHT, measured));
  }, [keyboardHeight]);

  const cellSize = Math.floor(Math.max(0, width - tokens.spacing.md * 2) / COLUMNS);

  const results = useMemo(() => {
    const trimmed = query.trim();
    if (trimmed) {
      const matches = searchEmojis(trimmed);
      return matches.length > 0 ? matches : ALL_EMOJIS;
    }
    return EMOJI_GROUPS.find((group) => group.key === activeGroup)?.emojis ?? ALL_EMOJIS;
  }, [activeGroup, query]);

  const handleSelect = useCallback(
    (emoji: string) => {
      onSelect(emoji);
      setRecents((current) => {
        const next = [emoji, ...current.filter((value) => value !== emoji)].slice(
          0,
          MAX_RECENT_EMOJIS,
        );
        void writeRecents(next);
        return next;
      });
    },
    [onSelect],
  );

  const renderCell = useCallback(
    ({ item }: { item: string }) => (
      <EmojiCell emoji={item} size={cellSize} onPress={handleSelect} />
    ),
    [cellSize, handleSelect],
  );

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        styles.panel,
        {
          height: panelHeight,
          backgroundColor: theme.colors.surfaceAlt,
          borderColor: theme.colors.border,
          opacity: revealAnim,
          transform: [
            {
              translateY: revealAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [12, 0],
              }),
            },
          ],
        },
      ]}
    >
      <View style={styles.searchRow}>
        <Input
          label="Search emoji"
          hideLabel
          value={query}
          onChangeText={setQuery}
          placeholder="Search emoji"
          autoCorrect={false}
          autoCapitalize="none"
          containerStyle={styles.searchInput}
        />
      </View>

      {recents.length > 0 && !query.trim() ? (
        <View style={styles.recentsRow}>
          <AppText variant="captionBold" tone="muted" style={styles.recentsLabel}>
            Recent
          </AppText>
          <View style={styles.recentsCells}>
            {recents.slice(0, COLUMNS).map((emoji) => (
              <EmojiCell key={`recent-${emoji}`} emoji={emoji} size={cellSize} onPress={handleSelect} />
            ))}
          </View>
        </View>
      ) : null}

      <FlatList
        data={results}
        keyExtractor={(item, index) => `${item}-${index}`}
        renderItem={renderCell}
        numColumns={COLUMNS}
        getItemLayout={(_, index) => ({
          length: cellSize,
          offset: cellSize * Math.floor(index / COLUMNS),
          index,
        })}
        keyboardShouldPersistTaps="always"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.gridContent}
        style={styles.grid}
      />

      {/* Category tabs sit at the BOTTOM, within thumb reach, which is where
          every reference app puts them on a phone. */}
      {!query.trim() ? (
        <View style={styles.tabs}>
          {EMOJI_GROUPS.map((group) => {
            const active = group.key === activeGroup;
            return (
              <Pressable
                key={group.key}
                onPress={() => setActiveGroup(group.key)}
                style={styles.tab}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={group.label}
              >
                {active ? <LiquidGlassFill glassRole="brandSoft" borderRadius={tokens.radius.full} /> : null}
                <AppText variant="bodyReadable">{group.icon}</AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderTopWidth: 2,
    borderBottomWidth: 2,
  },
  searchRow: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.sm,
  },
  searchInput: {
    marginBottom: 0,
  },
  recentsRow: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.xs,
  },
  recentsLabel: {
    marginBottom: tokens.spacing.xs,
  },
  recentsCells: {
    flexDirection: 'row',
  },
  grid: {
    flex: 1,
  },
  gridContent: {
    paddingHorizontal: tokens.spacing.md,
    paddingBottom: tokens.spacing.sm,
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabs: {
    flexDirection: 'row',
    paddingVertical: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.md,
    gap: tokens.spacing.xs,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: tokens.spacing.xs,
    borderRadius: tokens.radius.full,
    overflow: 'hidden',
  },
});

export default EmojiPickerPanel;
