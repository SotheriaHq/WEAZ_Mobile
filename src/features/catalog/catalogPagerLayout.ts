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

export function catalogRestorableOffset(target: number, measuredPage: number | undefined, contentHeight: number, viewportHeight: number): number | null {
  if (!Number.isFinite(target) || target <= 0) return 0;
  if (!measuredPage || contentHeight <= 0 || viewportHeight <= 0) return null;
  // Never mark a deep offset restored against a temporary short skeleton.
  return contentHeight - viewportHeight + 1 >= target ? target : null;
}

export function catalogEmptyTitle(visibility: string, isOwner: boolean): string {
  if (!isOwner) return 'No published content';
  switch (visibility) {
    case 'Private': return 'No private content';
    case 'Drafts': return 'No drafts';
    case 'In Review': return 'Nothing in review';
    case 'Needs Attention': return 'Nothing needs attention';
    case 'Changes Requested': return 'No changes requested';
    case 'Rejected': return 'No rejected content';
    default: return 'No published content';
  }
}
