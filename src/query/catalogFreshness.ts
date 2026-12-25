import type { QueryClient } from '@tanstack/react-query';

/** Keep cached cards visible while revalidating only the routed catalogue. */
export async function refreshCatalogQueries(
  queryClient: QueryClient,
  ownerId: string | null | undefined,
  profileId: string | null | undefined,
  staleOnly = false,
) {
  const keys: string[][] = [];
  if (ownerId) keys.push(['brand', 'collections', ownerId]);
  // The profile resolves the canonical owner. Never require its answer before
  // retrying it, or an offline cold catalogue cannot recover.
  if (profileId) keys.push(['brand', 'profile', profileId]);
  await Promise.all(keys.map(queryKey => staleOnly
    ? queryClient.refetchQueries({ queryKey, type: 'active', stale: true }, { cancelRefetch: false })
    : queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false })));
}
