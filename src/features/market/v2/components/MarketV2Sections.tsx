import React, { memo, useCallback, useMemo, useRef } from 'react';
import { useLatest } from '../marketV2Runtime';
import { FlatList, ScrollView, StyleSheet, View, type ViewToken } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { SeeMoreLink } from '@/components/ui/InlineNavLink';
import { Skeleton } from '@/components/ui/Skeleton';
import { CategoryTile } from '@/src/features/market/components/MarketEntityCards';
import { PRODUCT_CARD_BODY_HEIGHT } from '@/components/commerce/UnifiedProductCard';
import {
  MARKET_RHYTHM,
  getMarketSectionEmoji,
  resolveMarketSectionFormat,
} from '@/src/constants/marketSections';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

import {
  marketV2HomePreview,
  marketV2StyleEntries,
  type MarketV2StyleEntry,
  type MarketV2FacetOption,
  marketV2ItemKey,
  type MarketV2Item,
  type MarketV2Section,
} from '../marketV2Contract';
import type { MarketV2ImpressionCard } from '../marketV2Impressions';
import { MarketV2Card, type MarketV2CardContext } from './MarketV2Cards';

export const MARKET_V2_SIDE_PADDING = tokens.spacing.lg;
export const MARKET_V2_CARD_GAP = tokens.spacing.md;
const BRAND_TILE_WIDTH = 112;
const RUNWAY_LINE = 'Designs from the Runway, made to your measurements';

/** Width of a rail card: about two and a half fit on a phone. */
export const marketV2RailCardWidth = (screenWidth: number) =>
  Math.min(184, Math.max(150, Math.round(screenWidth * 0.42)));

/**
 * Snap a card to the edge after each flick; nothing is drawn for the scroll
 * itself. Direction lock and nested scrolling keep a sideways swipe from
 * stealing the page's vertical scroll.
 */
const railScrollProps = (interval: number) => ({
  horizontal: true as const,
  showsHorizontalScrollIndicator: false,
  overScrollMode: 'never' as const,
  decelerationRate: 'fast' as const,
  snapToInterval: interval,
  snapToAlignment: 'start' as const,
  directionalLockEnabled: true,
  nestedScrollEnabled: true,
  initialNumToRender: 4,
  maxToRenderPerBatch: 3,
  windowSize: 3,
  removeClippedSubviews: true,
});

export const MARKET_V2_VIEWABILITY = { itemVisiblePercentThreshold: 50, minimumViewTime: 500 } as const;

type RowImpressions = {
  setRowCards: (rowKey: string, cards: ReadonlyArray<MarketV2ImpressionCard>) => void;
};

const cardFor = (item: MarketV2Item, index: number): MarketV2ImpressionCard => ({
  key: marketV2ItemKey(item),
  position: item.position ?? index,
});

/**
 * Viewability for a sideways list. The handler identity must never change
 * while the list is mounted, so it reads the latest row through a ref.
 */
function useRailViewability(rowKey: string, impressions: RowImpressions) {
  const latest = useLatest({ rowKey, impressions });
  return useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const cards = viewableItems.flatMap((token) =>
      token.isViewable && token.item ? [cardFor(token.item as MarketV2Item, token.index ?? 0)] : [],
    );
    latest.current.impressions.setRowCards(latest.current.rowKey, cards);
  }).current;
}

export const MarketV2SectionHeader = memo(function MarketV2SectionHeader({
  emoji,
  title,
  line,
  personal,
  onViewAll,
  viewAllLabel,
}: {
  emoji: string;
  title: string;
  line: string | null;
  personal: boolean;
  onViewAll?: () => void;
  viewAllLabel?: string;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <AppText variant="subtitle" importantForAccessibility="no" accessibilityElementsHidden>
          {emoji}
        </AppText>
        <View style={styles.titleText}>
          <AppText variant="subtitle" accessibilityRole="header">
            {title}
          </AppText>
        </View>
        {onViewAll ? <SeeMoreLink onPress={onViewAll} ofWhat={title} label={viewAllLabel ?? 'View all'} /> : null}
      </View>
      {personal ? (
        <AppText variant="captionBold" tone="primary">
          For you
        </AppText>
      ) : null}
      {line ? (
        <AppText variant="caption" tone="muted">
          {line}
        </AppText>
      ) : null}
    </View>
  );
});

type SectionProps = {
  section: MarketV2Section;
  screenWidth: number;
  context: MarketV2CardContext;
  impressions: RowImpressions;
  onViewAll: (section: MarketV2Section) => void;
  /** The first item is already shown as the hero above this rail. */
  skipFirst?: boolean;
};

/** One server section, in the format its content calls for. Order and items are the server's. */
export const MarketV2SectionRow = memo(function MarketV2SectionRow({
  section,
  screenWidth,
  context,
  impressions,
  onViewAll,
  skipFirst = false,
}: SectionProps) {
  const { theme } = useTheme();
  const items = useMemo(() => (skipFirst ? section.items.slice(1) : section.items), [section.items, skipFirst]);
  const format = useMemo(
    () => resolveMarketSectionFormat(section.layout, section.items.map((item) => item.entityType)),
    [section.items, section.layout],
  );
  const onViewableItemsChanged = useRailViewability(section.key, impressions);
  const viewAll = useCallback(() => onViewAll(section), [onViewAll, section]);
  const cardWidth = marketV2RailCardWidth(screenWidth);
  const shelfWidth = Math.min(340, Math.round(screenWidth * 0.8));
  const tileWidth = Math.min(200, Math.max(150, Math.round((screenWidth - MARKET_V2_SIDE_PADDING - MARKET_V2_CARD_GAP) / 2.15)));
  if (!items.length) return null;

  const header = (
    <MarketV2SectionHeader
      emoji={getMarketSectionEmoji(section.key, format)}
      title={section.title}
      line={section.reason ?? section.subtitle ?? (section.template === 'FROM_RUNWAY' ? RUNWAY_LINE : null)}
      personal={section.personal}
      onViewAll={section.viewAll.enabled ? viewAll : undefined}
      viewAllLabel={section.viewAll.label}
    />
  );
  const keyOf = (item: MarketV2Item) => marketV2ItemKey(item);

  const width = format === 'collection-rail' ? shelfWidth : format === 'brand-rail' ? BRAND_TILE_WIDTH : format==='category-grid'?tileWidth:cardWidth;
  return (
    <View style={[styles.section, format === 'collection-rail' ? [styles.band, { backgroundColor: theme.colors.primarySoft }] : null]}>
      {header}
      <FlatList
        data={items}
        keyExtractor={keyOf}
        contentContainerStyle={format === 'brand-rail' ? styles.brandRailContent : styles.railContent}
        {...railScrollProps(width + (format === 'brand-rail' ? tokens.spacing.sm : MARKET_V2_CARD_GAP))}
        renderItem={({ item, index }) => (
          <MarketV2Card
            item={item}
            rowKey={section.key}
            position={item.position ?? index}
            width={width}
            height={format === 'product-rail' || format === 'product-grid' ? Math.round(width * 1.5) : undefined}
            context={context}
          />
        )}
        viewabilityConfig={MARKET_V2_VIEWABILITY}
        onViewableItemsChanged={onViewableItemsChanged}
      />
    </View>
  );
});

/** Bounded home-only discovery row. Full pagination remains on /market-section. */
export const MarketV2PiecesPreview=memo(function MarketV2PiecesPreview({items,screenWidth,context,onViewAll}:{
  items:ReadonlyArray<MarketV2Item>;screenWidth:number;context:MarketV2CardContext;onViewAll:()=>void;
}){
  const preview=marketV2HomePreview(items);
  const width=marketV2RailCardWidth(screenWidth);
  return <View style={styles.section}>
    <MarketV2SectionHeader emoji="✨" title="Market Pieces" line={null} personal={false} onViewAll={onViewAll}/>
    {preview.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} nestedScrollEnabled directionalLockEnabled contentContainerStyle={styles.railContent}>
      {preview.map((item,index)=><MarketV2Card key={marketV2ItemKey(item)} item={item} position={index} rowKey="market-catalogue" width={width} height={Math.round(width*1.5)} context={context}/>)}
    </ScrollView> : <View style={styles.emptyPreview}><AppText variant="small" tone="muted">No pieces match right now.</AppText></View>}
  </View>;
});

/** One inline row of real styles. Server cards keep their cover and telemetry;
 * available categories from existing facets add honest label tiles, never fake
 * media or a second catalogue request. */
export const MarketV2StyleRail=memo(function MarketV2StyleRail({section,facets,screenWidth,context,onOpenCategory,onViewAll,impressions}:{
  section:MarketV2Section|null;facets:ReadonlyArray<MarketV2FacetOption>;screenWidth:number;context:MarketV2CardContext;
  onOpenCategory:(category:MarketV2FacetOption)=>void;onViewAll:(section:MarketV2Section)=>void;impressions:RowImpressions;
}){
  const entries=useMemo(()=>marketV2StyleEntries(section?.items??[],facets),[section?.items,facets]);
  const width=Math.min(184,Math.max(148,Math.round(screenWidth*0.42)));
  const rowKey=section?.key??'market-style-categories';
  const latest=useLatest({section,impressions});
  const onViewable=useRef(({viewableItems}:{viewableItems:ViewToken[]})=>{
    const current=latest.current;
    if(!current.section)return;
    const cards=viewableItems.flatMap(token=>{
      const entry=token.item as MarketV2StyleEntry|null;
      return token.isViewable&&entry?.kind==='server'?[cardFor(entry.item,entry.item.position??token.index??0)]:[];
    });
    current.impressions.setRowCards(current.section.key,cards);
  }).current;
  if(!entries.length)return null;
  return <View style={styles.section}>
    <MarketV2SectionHeader emoji="🎨" title={section?.title??"Shop by Style"} line={null} personal={false}
      onViewAll={section?.viewAll.enabled?()=>onViewAll(section):undefined} viewAllLabel={section?.viewAll.label}/>
    <FlatList data={entries} keyExtractor={entry=>entry.key} contentContainerStyle={styles.railContent}
      {...railScrollProps(width+MARKET_V2_CARD_GAP)}
      renderItem={({item:entry,index})=>entry.kind==='server'
        ? <MarketV2Card item={entry.item} rowKey={rowKey} position={entry.item.position??index} width={width} context={context}/>
        : <CategoryTile width={width} title={entry.facet.label} cover={{}} onPress={()=>onOpenCategory(entry.facet)}/>}
      viewabilityConfig={MARKET_V2_VIEWABILITY} onViewableItemsChanged={onViewable}/>
  </View>;
});

/**
 * The lead of a curated section, shown large. Only a curated list gets one:
 * a hero is an editorial choice, never a pick the app makes for itself.
 */
export const MarketV2Hero = memo(function MarketV2Hero({
  section,
  screenWidth,
  context,
}: {
  section: MarketV2Section;
  screenWidth: number;
  context: MarketV2CardContext;
}) {
  const item = section.items[0];
  if (!item) return null;
  const width = screenWidth - MARKET_V2_SIDE_PADDING * 2;
  return (
    <View style={styles.section}>
      <MarketV2SectionHeader
        emoji={getMarketSectionEmoji(section.key, 'product-rail')}
        title={section.title}
        line={section.reason ?? section.subtitle}
        personal={section.personal}
      />
      <View style={styles.hero}>
        <MarketV2Card
          item={item}
          rowKey={`hero:${section.key}`}
          position={item.position ?? 0}
          width={width}
          height={Math.round(width * 0.9)}
          wrapTitle
          context={context}
        />
      </View>
    </View>
  );
});

/** Placeholder rails, the size of the rails that replace them. */
export const MarketV2SectionSkeleton = memo(function MarketV2SectionSkeleton({ screenWidth }: { screenWidth: number }) {
  const width = marketV2RailCardWidth(screenWidth);
  const height = Math.round(width * 1.5) + PRODUCT_CARD_BODY_HEIGHT;
  return (
    <View style={styles.section} accessibilityLabel="Loading the Market">
      <View style={styles.header}>
        <Skeleton width={168} height={24} borderRadius={tokens.radius.sm} />
      </View>
      <View style={styles.skeletonRow}>
        <Skeleton width={width} height={height} borderRadius={tokens.radius.lg} />
        <Skeleton width={width} height={height} borderRadius={tokens.radius.lg} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  emptyPreview:{paddingHorizontal:MARKET_V2_SIDE_PADDING},
  section: {
    gap: MARKET_RHYTHM.headerToContent,
  },
  band: {
    paddingVertical: tokens.spacing.xl,
  },
  header: {
    paddingHorizontal: MARKET_V2_SIDE_PADDING,
    gap: tokens.spacing.xs,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.sm,
  },
  titleText: {
    flex: 1,
    minWidth: 0,
  },
  railContent: {
    alignItems:'flex-start',
    paddingHorizontal: MARKET_V2_SIDE_PADDING,
    gap: MARKET_V2_CARD_GAP,
  },
  brandRailContent: {
    paddingHorizontal: MARKET_V2_SIDE_PADDING,
    gap: tokens.spacing.sm,
  },
  column: {
    gap: MARKET_V2_CARD_GAP,
  },
  hero: {
    paddingHorizontal: MARKET_V2_SIDE_PADDING,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: MARKET_V2_CARD_GAP,
    paddingHorizontal: MARKET_V2_SIDE_PADDING,
  },
});
