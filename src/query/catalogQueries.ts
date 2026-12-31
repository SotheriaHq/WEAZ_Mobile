import { useCallback } from 'react';
import { useQuery, useQueryClient, type QueryClient, type UseQueryResult } from '@tanstack/react-query';

import {
  brandApi,
  type BrandProfileDto,
  type CollectionDetailDto,
  type CollectionDto,
  type CollectionPublicationStatus,
  type CollectionScope,
} from '@/src/api/BrandApi';
import { getDesignDetail, type DesignDetail } from '@/src/api/DesignApi';
import {
  WIEZ_MEDIA_URL_GC_TIME_MS,
  WIEZ_QUERY_STALE_TIME_MS,
} from '@/src/query/queryClient';
import { queryKeys } from '@/src/query/queryKeys';

type EnabledOption = { enabled?: boolean };

type BrandCollectionsArgs = {
  ownerId?: string | null;
  scope?: CollectionScope;
  visibility?: 'PUBLIC' | 'PRIVATE';
  status?: CollectionPublicationStatus | CollectionPublicationStatus[];
  limit?: number;
  publicView?: boolean;
};

const isEnabled = (value: unknown, enabled = true) => Boolean(value) && enabled;

export function useBrandProfileQuery(brandId?: string | null, options?: EnabledOption & { viewerScope?: string }) {
  const queryKey = queryKeys.brand.profile(brandId, options?.viewerScope);
  return useQuery({
    queryKey,
    queryFn: () => brandApi.getProfileById(String(brandId), { forceRefresh: true, throwOnError: true }),
    enabled: isEnabled(brandId, options?.enabled ?? true),
    /**
     * Opts out of the global `refetchOnMount: false` perf default.
     *
     * The query cache is PERSISTED to storage, so without this a mount is
     * served data from a previous app launch and nothing ever refetches it —
     * the only escape was an explicit pull-to-refresh. For these queries that
     * is a correctness bug, not an acceptable stale read: it is what made a
     * brand's own email arrive blank on their profile, and what let catalog
     * tab counts sit on last session's numbers. `true` (not 'always') still
     * respects staleTime, so a remount inside the stale window is free and the
     * tab-navigator thrash the default guards against does not return.
     */
    refetchOnMount: true,
  });
}

export async function refreshBrandProfileQuery(queryClient: QueryClient, brandId?: string | null) {
  if (!brandId) return null;
  const data = await brandApi.getProfileById(brandId, { forceRefresh: true });
  queryClient.setQueryData(queryKeys.brand.profile(brandId), data);
  return data;
}

export function useBrandCollectionsQuery(args: BrandCollectionsArgs, options?: EnabledOption) {
  const { ownerId, scope = 'design', visibility, status, limit, publicView } = args;
  const queryKey = queryKeys.brand.collections(ownerId, { scope, visibility, status, limit, publicView });
  return useQuery({
    queryKey,
    queryFn: async () => {
      const result = await brandApi.getCollections({
        brandId: String(ownerId),
        scope,
        visibility,
        status,
        limit,
        publicView,
        forceRefresh: true,
      });
      return result.items;
    },
    enabled: isEnabled(ownerId, options?.enabled ?? true),
    refetchOnMount: true,
  });
}

export async function refreshBrandCollectionsQuery(
  queryClient: QueryClient,
  args: BrandCollectionsArgs,
) {
  if (!args.ownerId) return [];
  const scope = args.scope ?? 'design';
  const result = await brandApi.getCollections({
    brandId: args.ownerId,
    scope,
    visibility: args.visibility,
    status: args.status,
    limit: args.limit,
    publicView: args.publicView,
    forceRefresh: true,
  });
  queryClient.setQueryData(
    queryKeys.brand.collections(args.ownerId, {
      scope,
      visibility: args.visibility,
      status: args.status,
      limit: args.limit,
      publicView: args.publicView,
    }),
    result.items,
  );
  return result.items;
}

export function useBrandDraftsQuery(
  options?: EnabledOption & { ownerId?: string | null },
) {
  const queryKey = queryKeys.brand.collections(options?.ownerId ?? 'me', {
    scope: 'all',
    status: 'DRAFT',
  });
  return useQuery({
    queryKey,
    queryFn: async () => {
      // Drafts use the dedicated /designs/my/drafts endpoint (merged with store
      // drafts) via brandApi.getDrafts. `getMyDrafts` never existed and crashed
      // with "undefined is not a function" on catalogue entry.
      return brandApi.getDrafts({ ownerId: options?.ownerId, forceRefresh: true });
    },
    enabled: isEnabled(options?.ownerId, options?.enabled ?? true),
    // Matches the other two owner buckets. This query now runs on catalogue
    // entry (the tab bar needs its count before the tab is opened), so re-entry
    // inside the stale window must not refetch.
    staleTime: WIEZ_QUERY_STALE_TIME_MS,
    /**
     * Opts out of the global `refetchOnMount: false` perf default.
     *
     * The query cache is PERSISTED to storage, so without this a mount is
     * served data from a previous app launch and nothing ever refetches it —
     * the only escape was an explicit pull-to-refresh. For these queries that
     * is a correctness bug, not an acceptable stale read: it is what made a
     * brand's own email arrive blank on their profile, and what let catalog
     * tab counts sit on last session's numbers. `true` (not 'always') still
     * respects staleTime, so a remount inside the stale window is free and the
     * tab-navigator thrash the default guards against does not return.
     */
    refetchOnMount: true,
  });
}

/**
 * The owner's whole catalogue (both scopes, every page), fetched once per
 * refresh. Published/Private, In Review and Needs Attention are views of this
 * one list, so a focus refresh sends one request per endpoint instead of one
 * per bucket, every bucket lands in the same render, and status filtering
 * never runs after a server page limit has cut the list short.
 */
export const ownerCatalogueQueryKey = (ownerId?: string | null) =>
  queryKeys.brand.collections(ownerId, { scope: 'all', status: 'OWNER_CATALOGUE' });

const statusOf = (item: CollectionDto) =>
  (item.publicationStatus ?? item.status) as CollectionPublicationStatus;

function useOwnerCatalogueQuery(
  ownerId: string | null | undefined,
  enabled: boolean,
  select: (items: CollectionDto[]) => CollectionDto[],
) {
  return useQuery({
    queryKey: ownerCatalogueQueryKey(ownerId),
    queryFn: () => brandApi.getOwnerCatalogue(String(ownerId), { forceRefresh: true }),
    enabled: isEnabled(ownerId, enabled),
    select,
    staleTime: WIEZ_QUERY_STALE_TIME_MS,
    /**
     * Opts out of the global `refetchOnMount: false` perf default: the query
     * cache is persisted, so without this a mount shows the previous launch's
     * catalogue and counts. `true` still respects staleTime.
     */
    refetchOnMount: true,
  });
}

/**
 * Needs Attention = everything the owner must act on before it can go live.
 * CHANGES_REQUESTED shares the bucket with FAILED: to the owner both mean
 * "handed back to you, open it and change something".
 */
const NEEDS_ATTENTION: readonly CollectionPublicationStatus[] = [
  'FAILED',
  'PROCESSING',
  'CHANGES_REQUESTED',
] as CollectionPublicationStatus[];
const selectNeedsAttention = (items: CollectionDto[]) =>
  items.filter((item) => NEEDS_ATTENTION.includes(statusOf(item)));
const selectInReview = (items: CollectionDto[]) =>
  items.filter((item) => statusOf(item) === 'IN_REVIEW');

export function useBrandNeedsAttentionQuery(
  options?: EnabledOption & { ownerId?: string | null; isFocused?: boolean },
) {
  return useOwnerCatalogueQuery(options?.ownerId, options?.enabled ?? true, selectNeedsAttention);
}

/** Preloads on catalogue entry so the In Review count needs no tab tap. */
export function useBrandInReviewQuery(
  options?: EnabledOption & { ownerId?: string | null; isFocused?: boolean },
) {
  return useOwnerCatalogueQuery(options?.ownerId, options?.enabled ?? true, selectInReview);
}

/** The owner's own Published/Private (or review-status) list, from the same list. */
export function useOwnerCollectionsQuery(
  args: Pick<BrandCollectionsArgs, 'ownerId' | 'visibility' | 'status'>,
  options?: EnabledOption,
) {
  const { visibility, status } = args;
  const statuses = status ? (Array.isArray(status) ? status : [status]) : null;
  const statusKey = statuses?.join(',') ?? '';
  const select = useCallback(
    (items: CollectionDto[]) =>
      items.filter(
        (item) =>
          (!statuses || statuses.includes(statusOf(item))) &&
          (!visibility || item.visibility === visibility),
      ),
    // statusKey stands in for the array identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [statusKey, visibility],
  );
  return useOwnerCatalogueQuery(args.ownerId, options?.enabled ?? true, select);
}

export async function refreshBrandDraftsQuery(
  queryClient: QueryClient,
  ownerId?: string | null,
) {
  const drafts = await brandApi.getDrafts({ ownerId, forceRefresh: true });
  queryClient.setQueryData(
    queryKeys.brand.collections(ownerId ?? 'me', {
      scope: 'all',
      status: 'DRAFT',
    }),
    drafts,
  );
  return drafts;
}

export function useUserDesignsQuery(args: BrandCollectionsArgs, options?: EnabledOption) {
  return useBrandCollectionsQuery({ ...args, scope: 'design' }, options);
}

export function useCollectionDetailQuery(
  collectionId?: string | null,
  scope?: CollectionScope,
  options?: EnabledOption & { publicView?: boolean },
): UseQueryResult<CollectionDetailDto | null, Error> {
  const queryClient = useQueryClient();
  const initialData =
    scope === 'design'
      ? queryClient.getQueryData<CollectionDetailDto>(queryKeys.design.detail(collectionId))
      : undefined;

  return useQuery<CollectionDetailDto | null>({
    queryKey: queryKeys.brand.collectionDetail(collectionId, scope, options?.publicView),
    queryFn: async () => {
      const data = await brandApi.getCollectionDetail(String(collectionId), { scope, publicView: options?.publicView });
      if (scope === 'design') {
        queryClient.setQueryData(queryKeys.design.detail(collectionId), data);
      }
      return data;
    },
    enabled: isEnabled(collectionId, options?.enabled ?? true),
    initialData,
  });
}

export async function refreshCollectionDetailQuery(
  queryClient: QueryClient,
  collectionId?: string | null,
  scope?: CollectionScope,
  publicView = false,
) {
  if (!collectionId) return null;
  const data = await brandApi.getCollectionDetail(collectionId, { scope, forceRefresh: true, publicView });
  queryClient.setQueryData(queryKeys.brand.collectionDetail(collectionId, scope, publicView), data);
  if (scope === 'design') {
    queryClient.setQueryData(queryKeys.design.detail(collectionId), data);
  }
  return data;
}

export function useDesignDetailQuery(designId?: string | null, options?: EnabledOption) {
  const queryClient = useQueryClient();
  const initialData = queryClient.getQueryData<DesignDetail>(
    queryKeys.brand.collectionDetail(designId, 'design'),
  );

  return useQuery<DesignDetail>({
    queryKey: queryKeys.design.detail(designId),
    queryFn: async () => {
      const data = await getDesignDetail(String(designId));
      queryClient.setQueryData(queryKeys.brand.collectionDetail(designId, 'design'), data);
      return data;
    },
    enabled: isEnabled(designId, options?.enabled ?? true),
    initialData,
  });
}

export function useMediaPublicUrlQuery(fileId?: string | null, options?: EnabledOption) {
  return useQuery({
    queryKey: queryKeys.media.publicUrl(fileId),
    queryFn: () => brandApi.getPublicFileUrl(String(fileId)),
    enabled: isEnabled(fileId, options?.enabled ?? true),
    staleTime: WIEZ_QUERY_STALE_TIME_MS,
  });
}

export function useMediaSignedUrlQuery(fileId?: string | null, options?: EnabledOption) {
  return useQuery({
    queryKey: queryKeys.media.signedUrl(fileId),
    queryFn: () => brandApi.getPrivateSignedFileUrl(String(fileId)),
    enabled: isEnabled(fileId, options?.enabled ?? true),
    staleTime: WIEZ_QUERY_STALE_TIME_MS,
    // Not the stale time: evicting a signed URL the moment the screen unmounts
    // forces a re-mint per image on return, which re-downloads the grid.
    gcTime: WIEZ_MEDIA_URL_GC_TIME_MS,
  });
}

export const setCollectionDetailQueryData = (
  queryClient: QueryClient,
  collectionId: string,
  scope: CollectionScope | undefined,
  detail: unknown,
) => {
  queryClient.setQueryData(queryKeys.brand.collectionDetail(collectionId, scope), detail);
};

export const setBrandCollectionsQueryData = (
  queryClient: QueryClient,
  args: BrandCollectionsArgs,
  updater: (items: CollectionDto[]) => CollectionDto[],
) => {
  const scope = args.scope ?? 'design';
  queryClient.setQueryData<CollectionDto[]>(
    queryKeys.brand.collections(args.ownerId, {
      scope,
      visibility: args.visibility,
      status: args.status,
      limit: args.limit,
    }),
    (current) => updater(current ?? []),
  );
};

export const setBrandProfileQueryData = (
  queryClient: QueryClient,
  brandId: string,
  profile: BrandProfileDto | null,
) => {
  queryClient.setQueryData(queryKeys.brand.profile(brandId), profile);
};
