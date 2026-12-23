/**
 * CollectionsGrid - Mobile
 * Grid display for collections with masonry-like layout
 */

import React, { useCallback, useMemo } from 'react';
import {
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

import { useTheme } from '@/src/theme/ThemeProvider';
import { getCatalogOwnerCardLayout } from '@/src/utils/catalogOwnerCardPresentation';
import { CollectionCardSkeleton } from './CollectionCard';
import { InlineCardGrid, shouldCapGridHeight } from './InlineCardGrid';
import { HighlightRing } from './HighlightRing';
import { CatalogEntityCard } from './CatalogEntityCard';
import type { CollectionDto } from '@/src/api/BrandApi';
import { tokens } from '@/src/styles/tokens';
import { useFrameBatchedItems } from '@/src/hooks/useFrameBatchedItems';

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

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
  /** Status this grid is filtered to; cards matching it drop their status chip. */
  impliedStatus?: string | null;
  emptyComponent?: React.ReactNode;
  numColumns?: number;
  initialRenderCount?: number;
  batchRenderCount?: number;
  renderKey?: string;
  islandEndInset?: number;
  /** The card a notification pointed at: ringed, and scrolled into view. */
  highlightedId?: string | null;
}

export function catalogCollectionsForGrid(collections: CollectionDto[]) {
  const seen = new Set<string>();
  return collections.filter((item) => {
    if (!item?.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

const GRID_LAYOUT = {
  screenPadding: tokens.spacing.lg,
  columnGap: tokens.spacing.md,
  rowGap: tokens.spacing.md,
  verticalPadding: tokens.spacing.lg,
};

// ─────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────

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
  islandEndInset,
  highlightedId = null,
}: CollectionsGridProps) {
  const { width: screenWidth } = useWindowDimensions();
  const { theme } = useTheme();
  
  const screenPadding = GRID_LAYOUT.screenPadding;
  const columnGap = GRID_LAYOUT.columnGap;
  const resolvedNumColumns = useMemo(() => {
    // Phase 4 uses a balanced responsive grid; true uneven-column masonry should be a dedicated catalog layout pass.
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
  /**
   * A grid cannot draw the same card twice, and duplicate ids are how it tried.
   *
   * Callers merge several sources — server buckets plus in-flight upload tasks
   * — and a design that failed and was retried arrives from two of them at
   * once. That produced a duplicate React key on every render. Callers dedupe
   * at their own source too; this is the invariant the grid itself owns, so a
   * new caller cannot reintroduce it.
   */
  const uniqueCollections = useMemo(() => catalogCollectionsForGrid(collections), [collections]);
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

  // Loading skeleton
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
          <CollectionCardSkeleton key={i} width={cardWidth} isOwner={isOwner} />
        ))}
      </View>
    );
  }

  // Empty state
  if (!isLoading && uniqueCollections.length === 0 && emptyComponent) {
    return <>{emptyComponent}</>;
  }

  /*
    Up to four cards: the grid. More: the same two-per-row grid in a fixed
    area about two and a half rows tall that scrolls up and down inside
    itself (InlineCardGrid), so 50 designs never make a 25-row profile. The
    capped list is virtualized, so it takes every card; the plain grid keeps
    the frame-batched slice.
  */
  const inline = shouldCapGridHeight(uniqueCollections.length);
  return (
    <InlineCardGrid
      items={inline ? uniqueCollections : visibleCollections}
      keyOf={keyOfCollection}
      renderCard={renderCard}
      gridCardWidth={cardWidth}
      estimatedCardHeight={isOwner ? getCatalogOwnerCardLayout(cardWidth).cardHeight : undefined}
      sidePadding={screenPadding}
      columnGap={columnGap}
      rowGap={rowGap}
      paddingVertical={GRID_LAYOUT.verticalPadding}
      islandEndInset={islandEndInset}
      accessibilityLabel={`${uniqueCollections.length} designs, scroll for more`}
      scrollToKey={highlightedId}
    />
  );
});

// ─────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────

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
