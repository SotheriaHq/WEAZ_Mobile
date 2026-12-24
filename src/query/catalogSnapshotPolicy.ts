type CatalogSnapshotShape = { clientState: { queries: Array<{ queryKey: readonly unknown[]; state: { data?: unknown } }> } };

export function stripCatalogSnapshotCapabilities<T extends CatalogSnapshotShape>(
  snapshot: T,
  hasSignature: (value: string) => boolean,
  all = false,
): T {
  const clean = (value: unknown): unknown => {
    if (typeof value === 'string') return /^https?:\/\//i.test(value) && hasSignature(value) ? null : value;
    if (Array.isArray(value)) return value.map(clean);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, clean(entry)]));
  };
  const queries = snapshot.clientState.queries.map(query => {
    const [root, scope] = query.queryKey;
    const containsCatalogMedia =
      (root === 'brand' && (scope === 'profile' || scope === 'collections')) ||
      (root === 'store' && scope === 'brandProducts') || root === 'reviews';
    return (all || containsCatalogMedia)
      ? { ...query, state: { ...query.state, data: clean(query.state.data) } }
      : query;
  });
  return { ...snapshot, clientState: { ...snapshot.clientState, queries } };
}
