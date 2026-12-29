import { apiClient, getApiSessionScope, getApiSecurityIdentity, type SessionRequestConfig } from '@/src/api/httpClient';
import {
  mapCatalogTargetForLegacyApi,
  toSavedItemRequest,
  type CatalogTargetInput,
} from '@/src/features/catalog/catalogTarget';
import { queryClient, WIEZ_SAVED_STATUS_STALE_TIME_MS } from '@/src/query/queryClient';
import { queryKeys } from '@/src/query/queryKeys';
import { markClipsChanged } from '@/src/features/clipping/clipRevision';

export type SavedItemTargetType = 'COLLECTION' | 'COLLECTION_MEDIA';
export type SavedReferenceSession = { userId: string; scope: number; identity: string };

const unwrapData = <T,>(payload: unknown): T => {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
};

const savedPayloadForCatalogTarget = (target: CatalogTargetInput) => {
  const legacyTarget = mapCatalogTargetForLegacyApi(target);
  if (legacyTarget.targetType === 'PRODUCT') {
    throw new Error('Product favorites use the wishlist API, not /saved.');
  }
  // Two fields, never the mapper's breadcrumbs — see `toSavedItemRequest`.
  return toSavedItemRequest(legacyTarget);
};

const getLifecycleUserId = () => {
  const profile = queryClient.getQueryData<{
    id?: string | null;
    user?: { id?: string | null } | null;
  }>(queryKeys.auth.profile());
  return String(profile?.id ?? profile?.user?.id ?? '').trim() || null;
};

const savedRootQueryKey = () => queryKeys.saved.root(getLifecycleUserId());
const savedBatchQueryKey = (targetType: SavedItemTargetType, targetIds: string[]) =>
  queryKeys.saved.batch(getLifecycleUserId(), targetType, targetIds);

export const SavedItemsApi = {
  async saveItem(targetType: SavedItemTargetType, targetId: string): Promise<void> {
    await apiClient.post('/saved', { targetType, targetId });
    await queryClient.invalidateQueries({ queryKey: savedRootQueryKey() });
    markClipsChanged();
  },

  async saveCatalogTarget(target: CatalogTargetInput): Promise<void> {
    await apiClient.post('/saved', savedPayloadForCatalogTarget(target));
    await queryClient.invalidateQueries({ queryKey: savedRootQueryKey() });
    markClipsChanged();
  },

  async unsaveItem(targetType: SavedItemTargetType | 'DESIGN' | 'PRODUCT', targetId: string, session?: SavedReferenceSession): Promise<void> {
    const captured = session ?? { userId: getLifecycleUserId() ?? '', scope: getApiSessionScope(), identity: getApiSecurityIdentity() ?? '' };
    const current = () => captured.scope === getApiSessionScope() && captured.identity === getApiSecurityIdentity();
    if (!captured.userId || !captured.identity.startsWith(`${captured.userId}:`) || !current()) {
      throw new Error('Your sign-in session changed. Start this action again.');
    }
    const request: SessionRequestConfig = { data: { targetType, targetId }, _authScope: captured.scope, _securityIdentity: captured.identity };
    await apiClient.delete('/saved', request);
    if (!current()) return;
    await queryClient.invalidateQueries({ queryKey: queryKeys.saved.root(captured.userId) });
    if (current()) markClipsChanged();
  },

  async unsaveCatalogTarget(target: CatalogTargetInput): Promise<void> {
    await apiClient.delete('/saved', { data: savedPayloadForCatalogTarget(target) });
    await queryClient.invalidateQueries({ queryKey: savedRootQueryKey() });
    markClipsChanged();
  },

  async checkBatch(targetType: SavedItemTargetType, targetIds: string[]): Promise<Record<string, boolean>> {
    const normalizedIds = Array.from(new Set(targetIds.map((id) => String(id ?? '').trim()).filter(Boolean))).sort();
    if (normalizedIds.length === 0) return {};

    return queryClient.fetchQuery({
      queryKey: savedBatchQueryKey(targetType, normalizedIds),
      queryFn: async () => {
        const response = await apiClient.post('/saved/check/batch', {
          targetType,
          targetIds: normalizedIds,
        });
        const payload = unwrapData<unknown>(response.data);
        const rows: unknown[] = Array.isArray(payload) ? payload : Array.isArray((payload as any)?.items) ? (payload as any).items : [];
        return rows.reduce<Record<string, boolean>>((acc, row) => {
          const record = row && typeof row === 'object' ? row as Record<string, unknown> : {};
          const id = typeof record.targetId === 'string' ? record.targetId : typeof record.id === 'string' ? record.id : null;
          if (id) {
            acc[id] = Boolean(record.isSaved ?? record.saved);
          }
          return acc;
        }, {});
      },
      staleTime: WIEZ_SAVED_STATUS_STALE_TIME_MS,
    });
  },

  async checkCatalogTargetBatch(target: CatalogTargetInput, targetIds: string[]): Promise<Record<string, boolean>> {
    if (targetIds.length === 0) return {};
    const legacyTarget = savedPayloadForCatalogTarget(target);
    return this.checkBatch(legacyTarget.targetType as SavedItemTargetType, targetIds);
  },
};

export default SavedItemsApi;
