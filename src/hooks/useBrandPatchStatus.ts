import { useCallback, useEffect, useState } from 'react';

import { brandApi } from '@/src/api/BrandApi';
import {
  confirmBrandPatchStatus,
  isPatchListLoaded,
  seedBrandPatchStatus,
  subscribeBrandPatchChanges,
  toggleBrandPatch,
  useIsBrandPatched,
} from '@/src/features/patches/patchStore';


export const subscribeAllBrandPatchStatus = subscribeBrandPatchChanges;

export const setBrandPatchStatus = (brandId: string | null | undefined, value: boolean): void => {
  confirmBrandPatchStatus(brandId, value);
};

const normalizeBrandId = (value?: string | null) => {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized.length > 0 ? normalized : null;
};

const inFlightChecks = new Map<string, Promise<boolean>>();

function checkOnce(brandId: string): Promise<boolean> {
  const existing = inFlightChecks.get(brandId);
  if (existing) return existing;
  const request = brandApi
    .checkPatchStatus(brandId)
    .then((patched) => {
      seedBrandPatchStatus(brandId, Boolean(patched));
      return Boolean(patched);
    })
    .finally(() => inFlightChecks.delete(brandId));
  inFlightChecks.set(brandId, request);
  return request;
}

type UseBrandPatchStatusOptions = {
  brandId?: string | null;
  enabled?: boolean;
};

export class BrandPatchUnavailableError extends Error {
  constructor() {
    super('Patching is only available to shopper accounts.');
    this.name = 'BrandPatchUnavailableError';
  }
}

export function useBrandPatchStatus({ brandId, enabled = true }: UseBrandPatchStatusOptions) {
  const normalizedBrandId = normalizeBrandId(brandId);
  const isEnabled = Boolean(enabled && normalizedBrandId);
  const storePatched = useIsBrandPatched(isEnabled ? normalizedBrandId : null);
  const isPatched = isEnabled && storePatched;
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(
    async (options?: { force?: boolean; silent?: boolean }) => {
      if (!normalizedBrandId || !isEnabled) return false;
      if (isPatchListLoaded() && !options?.force) return isPatched;
      if (!options?.silent) setLoading(true);
      try {
        return await checkOnce(normalizedBrandId);
      } catch {
        return isPatched;
      } finally {
        if (!options?.silent) setLoading(false);
      }
    },
    [isEnabled, isPatched, normalizedBrandId],
  );

  const toggle = useCallback(async (): Promise<boolean | null> => {
    if (!normalizedBrandId || !isEnabled) {
      throw new BrandPatchUnavailableError();
    }
    const outcome = await toggleBrandPatch(normalizedBrandId);
    if (outcome.status === 'failed') throw outcome.error;
    if (outcome.status === 'superseded' || !outcome.changed) return null;
    return outcome.patched;
  }, [isEnabled, normalizedBrandId]);

  useEffect(() => {
    if (!normalizedBrandId || !isEnabled || isPatchListLoaded()) return;
    void checkOnce(normalizedBrandId).catch(() => undefined);
  }, [isEnabled, normalizedBrandId]);

  return {
    isPatched,
    loading,
    refresh,
    toggle,
  } as const;
}

export default useBrandPatchStatus;
