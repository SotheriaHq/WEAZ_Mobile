import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, View, type LayoutChangeEvent, type ListRenderItemInfo } from 'react-native';

import { tokens } from '@/src/styles/tokens';
import { useScreenChrome } from '@/src/system/ScreenChrome';

export type InlineCardGridProps<T> = {
  items: readonly T[];
  keyOf: (item: T) => string;
  renderCard: (item: T, width: number) => React.ReactNode;
  gridCardWidth: number;
  sidePadding: number;
  columnGap: number;
  rowGap: number;
  inlineAfter?: number;
  visibleRows?: number;
  estimatedCardHeight?: number;
  paddingVertical?: number;
  accessibilityLabel?: string;
  scrollToKey?: string | null;
};

export function shouldCapGridHeight(count: number, inlineAfter = 4): boolean {
  return count > inlineAfter;
}

export function cappedGridHeight(args: {
  cardHeight: number;
  rowGap: number;
  visibleRows: number;
  paddingVertical: number;
}): number {
  const { cardHeight, rowGap, visibleRows, paddingVertical } = args;
  return Math.round(cardHeight * visibleRows + rowGap * Math.floor(visibleRows) + paddingVertical);
}

export function fitGridHeightToViewport(args: {
  height: number;
  windowHeight: number;
  topInset: number;
  bottomClearance: number;
  margin: number;
}): number {
  const { height, windowHeight, topInset, bottomClearance, margin } = args;
  const available = Math.round(windowHeight - topInset - bottomClearance - margin);
  if (available <= 0) return height;
  return Math.min(height, available);
}

export function InlineCardGrid<T>({
  items,
  keyOf,
  renderCard,
  gridCardWidth,
  sidePadding,
  columnGap,
  rowGap,
  inlineAfter = 4,
  visibleRows = 2.5,
  estimatedCardHeight,
  paddingVertical = 0,
  accessibilityLabel,
  scrollToKey = null,
}: InlineCardGridProps<T>) {
  const capped = shouldCapGridHeight(items.length, inlineAfter);
  const { windowHeight, insets, standardScreenBottomPadding } = useScreenChrome();
  const [cardHeight, setCardHeight] = useState<number | null>(null);
  const listRef = useRef<FlatList<T>>(null);
  const scrolledToKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!capped || !scrollToKey || scrolledToKeyRef.current === scrollToKey) return;
    const index = items.findIndex((item) => keyOf(item) === scrollToKey);
    if (index < 0 || cardHeight === null) return;
    scrolledToKeyRef.current = scrollToKey;
    const offset = Math.floor(index / 2) * (cardHeight + rowGap);
    const frame = requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset, animated: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [capped, cardHeight, items, keyOf, rowGap, scrollToKey]);
  const onFirstCardLayout = useCallback((event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.height);
    if (next > 0) setCardHeight((current) => (current === next ? current : next));
  }, []);

  const renderCell = useCallback(
    ({ item, index }: ListRenderItemInfo<T>) => (
      <View style={{ width: gridCardWidth }} onLayout={index === 0 ? onFirstCardLayout : undefined}>
        {renderCard(item, gridCardWidth)}
      </View>
    ),
    [gridCardWidth, onFirstCardLayout, renderCard],
  );

  if (!capped) {
    return (
      <View
        style={[
          styles.grid,
          { paddingHorizontal: sidePadding, paddingVertical, gap: columnGap, rowGap },
        ]}
      >
        {items.map((card) => (
          <React.Fragment key={keyOf(card)}>{renderCard(card, gridCardWidth)}</React.Fragment>
        ))}
      </View>
    );
  }

  const height = fitGridHeightToViewport({
    height: cappedGridHeight({
      cardHeight: cardHeight ?? estimatedCardHeight ?? Math.round(gridCardWidth * 1.6),
      rowGap,
      visibleRows,
      paddingVertical,
    }),
    windowHeight,
    topInset: insets.top,
    bottomClearance: standardScreenBottomPadding,
    margin: tokens.spacing.lg,
  });

  return (
    <View style={{ height }}>
      <FlatList
        ref={listRef}
        data={items as T[]}
        numColumns={2}
        keyExtractor={keyOf}
        renderItem={renderCell}
        extraData={renderCard}
        accessibilityLabel={accessibilityLabel}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        nestedScrollEnabled
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
        columnWrapperStyle={{ gap: columnGap }}
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingTop: paddingVertical / 2, paddingBottom: paddingVertical / 2, gap: rowGap }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
