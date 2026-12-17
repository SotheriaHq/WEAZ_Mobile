import type { QueryClient } from '@tanstack/react-query';

/** Keep cached cards visible while revalidating only the routed catalogue. */
export async function refreshCatalogQueries(
  queryClient: QueryClient,
  ownerId: string | null | undefined,
  profileId: string | null | undefined,
  staleOnly = false,
) {
  if (!ownerId || !profileId) return;
  const keys = [['brand', 'collections', ownerId], ['brand', 'profile', profileId]];
  await Promise.all(keys.map(queryKey => staleOnly
    ? queryClient.refetchQueries({ queryKey, type: 'active', stale: true }, { cancelRefetch: false })
    : queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false })));
}
