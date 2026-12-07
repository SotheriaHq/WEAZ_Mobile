
import React, { useCallback, useMemo } from 'react';
import {
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

import { useTheme } from '@/src/theme/ThemeProvider';
import { CollectionCardSkeleton } from './CollectionCard';
import { InlineCardGrid, shouldCapGridHeight } from './InlineCardGrid';
import { HighlightRing } from './HighlightRing';
import { CatalogEntityCard } from './CatalogEntityCard';
import type { CollectionDto } from '@/src/api/BrandApi';
import { tokens } from '@/src/styles/tokens';
import { useFrameBatchedItems } from '@/src/hooks/useFrameBatchedItems';


interface CollectionsGridProps {
  collections: CollectionDto[];
  isLoading?: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  onEndReached?: () => void;
  onCollectionPress?: (collection: CollectionDto) => void;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  onLike?: (id: string) => void;
  onComment?: (id: string) => void;
  onShare?: (id: string) => void;
  onSave?: (collection: CollectionDto) => void;
  onClientRetry?: (collection: CollectionDto) => void;
  onClientDismiss?: (collection: CollectionDto) => void;
  savedById?: Record<string, boolean>;
  saveBusyById?: Record<string, boolean>;
  isOwner?: boolean;
  showDrafts?: boolean;
  impliedStatus?: string | null;
  emptyComponent?: React.ReactNode;
  numColumns?: number;
  initialRenderCount?: number;
  batchRenderCount?: number;
  renderKey?: string;
  highlightedId?: string | null;
}

const GRID_LAYOUT = {
  screenPadding: tokens.spacing.lg,
  columnGap: tokens.spacing.md,
  rowGap: tokens.spacing.md,
  verticalPadding: tokens.spacing.lg,
};


export const CollectionsGrid = React.memo(function CollectionsGrid({
  collections,
  isLoading = false,
  isRefreshing = false,
  onRefresh,
  onEndReached,
  onCollectionPress,
  onEdit,
  onDelete,
  onLike,
  onComment,
  onShare,
  onSave,
  onClientRetry,
  onClientDismiss,
  savedById,
  saveBusyById,
  isOwner = false,
  showDrafts = false,
  impliedStatus = null,
  emptyComponent,
  numColumns,
  initialRenderCount = 6,
  batchRenderCount = 6,
  renderKey,
  highlightedId = null,
}: CollectionsGridProps) {
  const { width: screenWidth } = useWindowDimensions();
  const { theme } = useTheme();
  
  const screenPadding = GRID_LAYOUT.screenPadding;
  const columnGap = GRID_LAYOUT.columnGap;
  const resolvedNumColumns = useMemo(() => {
    if (typeof numColumns === 'number' && numColumns > 0) return numColumns;
    if (screenWidth >= 1024) return 4;
    if (screenWidth >= 700) return 3;
    return 2;
  }, [numColumns, screenWidth]);
  const rowGap = GRID_LAYOUT.rowGap;
  const cardWidth = useMemo(() => {
    const totalColumnGap = columnGap * Math.max(0, resolvedNumColumns - 1);
    const availableWidth = screenWidth - screenPadding * 2 - totalColumnGap;
    return Math.floor(availableWidth / resolvedNumColumns);
  }, [columnGap, resolvedNumColumns, screenPadding, screenWidth]);
  const uniqueCollections = useMemo(() => {
    const seen = new Set<string>();
    return collections.filter((item) => {
      if (!item?.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [collections]);
  const visibleCollections = useFrameBatchedItems(uniqueCollections, {
    initialCount: initialRenderCount,
    batchCount: batchRenderCount,
    resetKey: renderKey ?? `${resolvedNumColumns}:${uniqueCollections.length}`,
  });

  const renderCard = useCallback(
    (item: CollectionDto, width: number) => {
      const isDraft = item.status === 'DRAFT' || showDrafts;

      return (
        <View style={[styles.cardWrapper, { width }]}>
          <CatalogEntityCard
            collection={item}
            cardWidth={width}
            isDraft={isDraft}
            impliedStatus={impliedStatus}
            isOwner={isOwner}
            onPress={onCollectionPress}
            onEdit={onEdit}
            onDelete={onDelete}
            onLike={onLike}
            onComment={onComment}
            onShare={onShare}
            onSave={onSave}
            onClientRetry={onClientRetry}
            onClientDismiss={onClientDismiss}
            isSaved={Boolean(savedById?.[item.id])}
            saveBusy={Boolean(saveBusyById?.[item.id])}
          />
          {/* A sibling after the card, never a wrapper: clearing it must not
              remount the card. */}
          {highlightedId === item.id ? <HighlightRing /> : null}
        </View>
      );
    },
    [isOwner, onClientDismiss, onClientRetry, onCollectionPress, onComment, onDelete, onEdit, onLike, onSave, onShare, saveBusyById, savedById, showDrafts, impliedStatus, highlightedId],
  );
  const keyOfCollection = useCallback((item: CollectionDto) => item.id, []);

  if (isLoading && uniqueCollections.length === 0) {
    return (
      <View
        style={[
          styles.skeletonGrid,
          {
            paddingHorizontal: screenPadding,
            paddingVertical: GRID_LAYOUT.verticalPadding,
            gap: columnGap,
          },
        ]}
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <CollectionCardSkeleton key={i} width={cardWidth} />
        ))}
      </View>
    );
  }

  if (!isLoading && uniqueCollections.length === 0 && emptyComponent) {
    return <>{emptyComponent}</>;
  }

  const inline = shouldCapGridHeight(uniqueCollections.length);
  return (
    <InlineCardGrid
      items={inline ? uniqueCollections : visibleCollections}
      keyOf={keyOfCollection}
      renderCard={renderCard}
      gridCardWidth={cardWidth}
      sidePadding={screenPadding}
      columnGap={columnGap}
      rowGap={rowGap}
      paddingVertical={GRID_LAYOUT.verticalPadding}
      accessibilityLabel={`${uniqueCollections.length} designs, scroll for more`}
      scrollToKey={highlightedId}
    />
  );
});


const styles = StyleSheet.create({
  grid: {
  },
  row: {
  },
  cardWrapper: {
  },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});

export default CollectionsGrid;
