const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const MAX_ITEMS = 3;
const MAX_DISPLAY_MS = 30_000;
const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export type SponsoredPlacement = {
  id: string;
  productId: string;
  headline: string;
  label: 'Sponsored';
  expiresAt: number;
};

export function sponsoredCategory(market: string | undefined, categoryIds: readonly string[]): string | null {
  if (market !== 'NG' || categoryIds.length !== 1 || !UUID.test(categoryIds[0])) return null;
  return categoryIds[0];
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function parseSponsoredPlacements(payload: unknown, now = Date.now()): SponsoredPlacement[] {
  const envelope = record(payload);
  const body = envelope && 'data' in envelope ? record(envelope.data) : envelope;
  if (!body || !Array.isArray(body.items)) return [];

  const results: SponsoredPlacement[] = [];
  const seen = new Set<string>();
  for (const value of body.items.slice(0, MAX_ITEMS)) {
    const item = record(value);
    if (!item) continue;
    const { id, productId, headline, label, validUntil } = item;
    const expiry = typeof validUntil === 'string' && UTC_TIMESTAMP.test(validUntil) ? Date.parse(validUntil) : NaN;
    if (
      typeof id !== 'string' || !UUID.test(id) || seen.has(id)
      || typeof productId !== 'string' || !UUID.test(productId)
      || typeof headline !== 'string' || !headline.trim() || headline.length > 160
      || label !== 'Sponsored' || !Number.isFinite(expiry) || expiry <= now
    ) continue;
    seen.add(id);
    results.push({ id, productId, headline: headline.trim(), label, expiresAt: Math.min(expiry, now + MAX_DISPLAY_MS) });
  }
  return results;
}

export async function readSponsoredPlacements(
  baseUrl: string,
  market: string | undefined,
  categoryIds: readonly string[],
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<SponsoredPlacement[]> {
  const categoryId = sponsoredCategory(market, categoryIds);
  if (!categoryId || signal.aborted) return [];
  try {
    const base = new URL(baseUrl);
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) return [];
    const url = `${base.toString().replace(/\/+$/, '')}/sponsored-placements?categoryId=${encodeURIComponent(categoryId)}&market=NG`;
    const response = await request(url, {
      method: 'GET',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok || signal.aborted) return [];
    const placements = parseSponsoredPlacements(await response.json());
    return signal.aborted ? [] : placements;
  } catch {
    return [];
  }
}
