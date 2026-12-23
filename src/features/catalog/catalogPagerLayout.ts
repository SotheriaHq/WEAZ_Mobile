export type CatalogPageMeasurements = { scope: string; values: Record<string, number> };
const NO_HEIGHTS: Record<string, number> = {};

export function catalogMeasurementScope(brandId: string | null, viewerScope: string, width: number): string {
  return JSON.stringify([brandId, viewerScope, Math.max(0, Math.round(width))]);
}

export function catalogPageHeights(measurements: CatalogPageMeasurements, scope: string): Record<string, number> {
  return measurements.scope === scope ? measurements.values : NO_HEIGHTS;
}

export function recordCatalogPageHeight(
  measurements: CatalogPageMeasurements,
  currentScope: string,
  eventScope: string,
  page: string,
  measuredHeight: number,
): CatalogPageMeasurements {
  if (currentScope !== eventScope || !Number.isFinite(measuredHeight) || measuredHeight <= 0) return measurements;
  const values = catalogPageHeights(measurements, currentScope);
  const height = Math.ceil(measuredHeight);
  if (values[page] === height) return measurements;
  return { scope: currentScope, values: { ...values, [page]: height } };
}

export function catalogPagePlaceholderHeight(measured: number | undefined, estimated: number): number | undefined {
  return measured === undefined ? estimated : undefined;
}

export function catalogPagerHeight(
  target: number | undefined,
  current: number | undefined,
  estimate: number,
  transitioning: boolean,
): number {
  return transitioning
    ? Math.max(current ?? estimate, target ?? estimate, estimate)
    : target ?? current ?? estimate;
}

export function catalogPagerIndex(offset: number, width: number, count: number): number {
  if (!Number.isFinite(offset) || !Number.isFinite(width) || width <= 0 || count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(offset / width)));
}
