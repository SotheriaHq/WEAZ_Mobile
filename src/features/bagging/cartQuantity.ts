export function normalizeCartQuantityLimit(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 99 ? value : null;
}

export function cartLineQuantityBlocked(line: { quantity: number; maxQuantity?: number | null }): boolean {
  const limit = normalizeCartQuantityLimit(line.maxQuantity);
  return limit !== undefined && (limit === null || line.quantity > limit);
}
