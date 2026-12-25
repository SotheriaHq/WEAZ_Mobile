import type { CollectionDetailDto } from '@/src/api/BrandApi';

const filled = (value?: string | null) => value?.trim() || null;

export function marketDesignPublicBrand(detail?: CollectionDetailDto | null) {
  const owner = detail?.owner;
  const name = filled(owner?.brand?.name) ?? filled(owner?.brandFullName);
  const id = filled(detail?.brandId) ?? filled(owner?.brand?.id);
  return { name, id };
}

export function hasCompleteMarketDesign(detail: CollectionDetailDto | null | undefined, id: string) {
  const brand = marketDesignPublicBrand(detail);
  return Boolean(detail && (detail.designId ?? detail.id) === id && filled(detail.title) &&
    detail.medias?.length && brand.id && brand.name &&
    Object.prototype.hasOwnProperty.call(detail, 'minPrice') &&
    Object.prototype.hasOwnProperty.call(detail, 'maxPrice'));
}

export function marketDesignPrice(
  detail: CollectionDetailDto | null,
  format: (amount: number) => string | null,
  now = Date.now(),
) {
  const band = (min?: number | null, max?: number | null) => {
    const low = typeof min === 'number' && Number.isFinite(min) ? format(min) : null;
    const high = typeof max === 'number' && Number.isFinite(max) ? format(max) : null;
    return low && high && low !== high ? `${low} – ${high}` : low ?? high;
  };
  const base = band(detail?.minPrice, detail?.maxPrice);
  const starts = detail?.saleStartAt ? Date.parse(detail.saleStartAt) : null;
  const ends = detail?.saleEndAt ? Date.parse(detail.saleEndAt) : null;
  const sale = (starts === null || starts <= now) && (ends === null || ends > now)
    ? band(detail?.saleMinPrice, detail?.saleMaxPrice) : null;
  return { current: sale ?? base, former: sale && base !== sale ? base : null };
}

/** Review expansion is only for the exact, hydrated, currently public design. */
export function marketDesignPublicReviewId(detail: CollectionDetailDto | null | undefined, id: string): string | null {
  return detail && (detail.designId ?? detail.id) === id && detail.visibility === 'PUBLIC' && detail.status === 'PUBLISHED' ? id : null;
}
