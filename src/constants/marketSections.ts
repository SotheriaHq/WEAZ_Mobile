import { tokens } from '@/src/styles/tokens';


export type MarketSectionLayoutKey =
  | 'HORIZONTAL_RAIL'
  | 'PRODUCT_GRID'
  | 'COLLECTION_RAIL'
  | 'CATEGORY_GRID'
  | 'BRAND_RAIL';

export type MarketSectionFormat =
  | 'product-rail'
  | 'product-grid'
  | 'collection-rail'
  | 'brand-rail'
  | 'category-grid';

const FORMAT_BY_LAYOUT: Record<MarketSectionLayoutKey, MarketSectionFormat> = {
  HORIZONTAL_RAIL: 'product-rail',
  PRODUCT_GRID: 'product-grid',
  COLLECTION_RAIL: 'collection-rail',
  BRAND_RAIL: 'brand-rail',
  CATEGORY_GRID: 'category-grid',
};

export function resolveMarketSectionFormat(
  layout: string | null | undefined,
  entityTypes: ReadonlyArray<string>,
): MarketSectionFormat {
  const total = entityTypes.length;
  const count = (type: string) => entityTypes.filter((entry) => entry === type).length;
  const only = (type: string) => total > 0 && count(type) === total;

  if (only('COLLECTION')) return 'collection-rail';
  if (only('BRAND')) return 'brand-rail';
  if (only('CATEGORY')) return 'category-grid';

  const fromLayout = FORMAT_BY_LAYOUT[(layout ?? '') as MarketSectionLayoutKey];
  if (fromLayout === 'product-grid') return 'product-grid';
  if (total > 0 && count('PRODUCT') + count('DESIGN') > 0) return 'product-rail';
  return fromLayout ?? 'product-rail';
}

export const MARKET_SECTION_EMOJI: Record<string, string> = {
  'hot-right-now': '🔥',
  'fresh-drops': '✨',
  'picked-for-you': '🎯',
  'new-designers-to-watch': '🌱',
  'shop-by-style': '🎨',
  'loved-near-you': '📍',
  'shop-the-look': '🧵',
  'almost-gone': '⏳',
  'still-thinking-about-these': '💭',
  'more-from-brands-you-like': '🏷️',
  'style-picks-of-the-week': '💫',
  'custom-fit': '✂️',
  'for-moodboard': '📌',
  adire: '🌀',
  'latest-collections': '🧵',
};

const EMOJI_BY_FORMAT: Record<MarketSectionFormat, string> = {
  'product-rail': '✨',
  'product-grid': '⏳',
  'collection-rail': '🧵',
  'brand-rail': '🏷️',
  'category-grid': '🎨',
};

export function getMarketSectionEmoji(key: string, format: MarketSectionFormat): string {
  return MARKET_SECTION_EMOJI[key] ?? EMOJI_BY_FORMAT[format];
}

export const MARKET_RHYTHM = {
  headerToContent: tokens.spacing.md,
  betweenSections: tokens.spacing['3xl'],
} as const;
