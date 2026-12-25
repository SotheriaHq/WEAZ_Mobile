import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/src/auth/AuthContext';
import { useToast } from '@/src/toast/ToastContext';
import { useBagFlow } from '@/src/features/bagging/BagFlowContext';
import { useBagCount } from '@/src/features/bagging/BagCountContext';
import { MobileStoreApi, type BagSourceType, type CartState, type CustomBagState, type ProductBagStatus } from '@/src/api/StoreApi';
import { captureBagSessionScope, type BagSessionScope } from './bagSessionScope';
import { baggingService, type AddCustomOrderBagPayload, type AddStandardBagPayload } from '@/src/services/bagging';

type BagProductInput = {
  id: string;
  name?: string;
  sourceType?: BagSourceType;
  sourceId?: string;
  selectedSize?: string | null;
  selectedColor?: string | null;
};

type BagInteractionCallbacks = {
  onOpenSelector?: (status: ProductBagStatus, product: BagProductInput) => void;
  onOpenCustomFlow?: (status: ProductBagStatus, product: BagProductInput) => void;
  onOpenFittings?: (status: ProductBagStatus, product: BagProductInput) => void;
  onRequireAuth?: (product: BagProductInput, action: ProductBagStatus['ui']['defaultAction']) => void;
  onOpenExistingBag?: (status: ProductBagStatus, product: BagProductInput) => void;
};

type BagFlowBagOptions = {
  suppressAuthPrompt?: boolean;
};

const BAG_STATUS_CACHE_TTL_MS = 8_000;

const cachedBagStatusByKey = new Map<string, { status: ProductBagStatus; expiresAt: number }>();
const inflightBagStatusByKey = new Map<string, Promise<ProductBagStatus>>();

const toSourceKey = (sourceType: BagSourceType, sourceId: string) => `${sourceType}:${sourceId}`;
const toProductKey = (productId: string) => toSourceKey('PRODUCT', productId);

const getCachedBagStatus = (key: string) => {
  const cached = cachedBagStatusByKey.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    cachedBagStatusByKey.delete(key);
    return null;
  }
  return cached.status;
};

const setCachedBagStatus = (key: string, status: ProductBagStatus) => {
  cachedBagStatusByKey.set(key, {
    status,
    expiresAt: Date.now() + BAG_STATUS_CACHE_TTL_MS,
  });
};

const clearCachedBagStatus = (key?: string) => {
  if (key) {
    cachedBagStatusByKey.delete(key);
    inflightBagStatusByKey.delete(key);
    return;
  }
  cachedBagStatusByKey.clear();
  inflightBagStatusByKey.clear();
};

const resolveBagStatus = (
  key: string,
  fetcher: () => Promise<ProductBagStatus>,
  scope: BagSessionScope,
  options?: { forceRefresh?: boolean },
) => {
  scope.assert();
  key = `${scope.key}:${key}`;
  if (options?.forceRefresh) {
    clearCachedBagStatus(key);
  } else {
    const cached = getCachedBagStatus(key);
    if (cached) return Promise.resolve(cached);

    const inflight = inflightBagStatusByKey.get(key);
    if (inflight) return inflight;
  }

  const request = fetcher().then((status) => {
    scope.assert();
    if (inflightBagStatusByKey.get(key) !== request) throw new Error('A newer bag status check is underway.');
    setCachedBagStatus(key, status);
    return status;
  });
  inflightBagStatusByKey.set(key, request);
  void request.finally(() => {
    if (inflightBagStatusByKey.get(key) === request) {
      inflightBagStatusByKey.delete(key);
    }
  }).catch(() => undefined);
  return request;
};

export function useMobileBagging() {
  const { status: authStatus, user } = useAuth();
  const toast = useToast();
  const bagFlow = useBagFlow();
  const { count: globalBagCount, refreshGlobalBagCount } = useBagCount();
  const [standardCart, setStandardCart] = useState<CartState | null>(null);
  const [customBag, setCustomBag] = useState<CustomBagState | null>(null);
  const [statusByProductId, setStatusByProductId] = useState<Record<string, ProductBagStatus>>({});
  const [statusBySourceKey, setStatusBySourceKey] = useState<Record<string, ProductBagStatus>>({});
  const [loadingByProductId, setLoadingByProductId] = useState<Record<string, boolean>>({});
  const [errorByProductId, setErrorByProductId] = useState<Record<string, string | null>>({});
  const renderScope = captureBagSessionScope(authStatus === 'authenticated' ? user?.id ?? null : null);
  const authIdentityRef = useRef(renderScope.key);
  const displayedScope = authIdentityRef.current === renderScope.key && renderScope.current();
  const startScope = useCallback(() => renderScope, [renderScope.key,authStatus,user?.id]);

  const sourceKey = useCallback((sourceType: BagSourceType, sourceId: string) => toSourceKey(sourceType, sourceId), []);

  const setLoading = useCallback((productId: string, loading: boolean) => {
    setLoadingByProductId((prev) => {
      const next = { ...prev };
      if (loading) next[productId] = true;
      else delete next[productId];
      return next;
    });
  }, []);

  const refreshBagState = useCallback(async (scope = startScope()) => {
    scope.assert();
    const [cart, custom] = await Promise.all([
      MobileStoreApi.getCart(scope.config),
      MobileStoreApi.listCustomBag(scope.config),
      refreshGlobalBagCount({ forceRefresh: true, scope }),
    ]);
    scope.assert();
    setStandardCart(cart);
    setCustomBag(custom);
    return { cart, custom };
  }, [refreshGlobalBagCount,startScope]);

  useEffect(() => {
    const nextIdentity = renderScope.key;
    if (authIdentityRef.current !== nextIdentity) {
      clearCachedBagStatus();
      authIdentityRef.current = nextIdentity;
      setStandardCart(null);
      setCustomBag(null);
      setStatusByProductId({});
      setStatusBySourceKey({});
      setLoadingByProductId({});
      setErrorByProductId({});
    }
  }, [renderScope.key]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        clearCachedBagStatus();
      }
    });

    return () => subscription.remove();
  }, []);

  const prepareBag = useCallback(
    async (productId: string, options?: { forceRefresh?: boolean }, scope = startScope()) => {
      scope.assert();
      setLoading(productId, true);
      setErrorByProductId((prev) => ({ ...prev, [productId]: null }));
      try {
        const status = await resolveBagStatus(
          toProductKey(productId),
          () => baggingService.prepareBag(productId, scope.config),
          scope,
          options,
        );
        scope.assert();
        setStatusByProductId((prev) => ({ ...prev, [productId]: status }));
        const nextSourceType = status.sourceType;
        const nextSourceId = status.sourceId;
        if (nextSourceType && nextSourceId) {
          setStatusBySourceKey((prev) => ({ ...prev, [sourceKey(nextSourceType, nextSourceId)]: status }));
        }
        return status;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to check bag status.';
        if (scope.current()) setErrorByProductId((prev) => ({ ...prev, [productId]: message }));
        throw error;
      } finally {
        if (scope.current()) setLoading(productId, false);
      }
    },
    [setLoading, sourceKey, startScope],
  );

  const prepareSourceBag = useCallback(
    async (sourceType: BagSourceType, sourceId: string, options?: { forceRefresh?: boolean }, scope = startScope()) => {
      scope.assert();
      const key = sourceKey(sourceType, sourceId);
      setLoading(key, true);
      setErrorByProductId((prev) => ({ ...prev, [key]: null }));
      try {
        const status = await resolveBagStatus(
          key,
          () => baggingService.prepareSourceBag(sourceType, sourceId, scope.config),
          scope,
          options,
        );
        scope.assert();
        setStatusBySourceKey((prev) => ({ ...prev, [key]: status }));
        if (sourceType === 'PRODUCT') {
          setStatusByProductId((prev) => ({ ...prev, [sourceId]: status }));
        }
        return status;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to check bag status.';
        if (scope.current()) setErrorByProductId((prev) => ({ ...prev, [key]: message }));
        throw error;
      } finally {
        if (scope.current()) setLoading(key, false);
      }
    },
    [setLoading, sourceKey, startScope],
  );

  const addStandard = useCallback(
    async (payload: AddStandardBagPayload, scope = startScope()) => {
      scope.assert();
      setLoading(payload.productId, true);
      setErrorByProductId((prev) => ({ ...prev, [payload.productId]: null }));
      try {
        clearCachedBagStatus(`${scope.key}:${toProductKey(payload.productId)}`);
        const result = await baggingService.addStandard(payload, scope.config);
        scope.assert();
        await refreshBagState(scope);
        scope.assert();
        const status = await prepareBag(payload.productId, { forceRefresh: true }, scope);
        scope.assert();
        setStatusByProductId((prev) => ({ ...prev, [payload.productId]: status }));
        const nextSourceType = status.sourceType;
        const nextSourceId = status.sourceId;
        if (nextSourceType && nextSourceId) {
          setStatusBySourceKey((prev) => ({ ...prev, [sourceKey(nextSourceType, nextSourceId)]: status }));
        }
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to update standard bag.';
        if (scope.current()) { setErrorByProductId((prev) => ({ ...prev, [payload.productId]: message }));
          toast.error(message); }
        throw error;
      } finally {
        if (scope.current()) setLoading(payload.productId, false);
      }
    },
    [prepareBag, refreshBagState, setLoading, sourceKey, toast, startScope],
  );

  const addCustomOrder = useCallback(
    async (productId: string, payload: AddCustomOrderBagPayload, sourceType: BagSourceType = 'PRODUCT', sourceId = productId, scope = startScope()) => {
      scope.assert();
      const key = sourceType === 'PRODUCT' ? productId : sourceKey(sourceType, sourceId);
      setLoading(key, true);
      setErrorByProductId((prev) => ({ ...prev, [key]: null }));
      try {
        clearCachedBagStatus(`${scope.key}:${key}`);
        await baggingService.addCustomOrder(payload, scope.config);
        scope.assert();
        await refreshBagState(scope);
        scope.assert();
        const status = sourceType === 'PRODUCT'
          ? await prepareBag(productId, { forceRefresh: true }, scope)
          : await prepareSourceBag(sourceType, sourceId, { forceRefresh: true }, scope);
        scope.assert();
        if (sourceType === 'PRODUCT') {
          setStatusByProductId((prev) => ({ ...prev, [productId]: status }));
        }
        setStatusBySourceKey((prev) => ({ ...prev, [sourceKey(sourceType, sourceId)]: status }));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to update custom bag.';
        if (scope.current()) { setErrorByProductId((prev) => ({ ...prev, [key]: message }));
          toast.error(message); }
        throw error;
      } finally {
        if (scope.current()) setLoading(key, false);
      }
    },
    [prepareBag, prepareSourceBag, refreshBagState, setLoading, sourceKey, toast, startScope],
  );

  const getStatus = useCallback(
    (productId: string) => displayedScope ? statusByProductId[productId] ?? null : null,
    [statusByProductId, displayedScope],
  );

  const getSourceStatus = useCallback(
    (sourceType: BagSourceType, sourceId: string) => displayedScope ? statusBySourceKey[sourceKey(sourceType, sourceId)] ?? null : null,
    [sourceKey, statusBySourceKey, displayedScope],
  );

  const getBagAction = useCallback(
    (productId: string, fallbackDisabled = false): ProductBagStatus['ui']['defaultAction'] => {
      const status = getStatus(productId);
      if (!status) return fallbackDisabled ? 'DISABLED' : 'ADD_STANDARD';
      return status.ui.defaultAction;
    },
    [getStatus],
  );

  const getPulseStatus = useCallback(
    (productId: string, fallbackDisabled = false): ProductBagStatus['ui']['heartbeatState'] => {
      if (displayedScope && loadingByProductId[productId]) return 'bagging';
      const status = getStatus(productId);
      if (!status) return fallbackDisabled ? 'disabled' : 'not_bagged';
      if (status.standard.inBag || status.custom.alreadyBagged) return 'currently_bagged';
      if (status.userState.hasPreviouslyBaggedOrOrdered) return 'previously_bagged';
      return status.ui.heartbeatState;
    },
    [getStatus, loadingByProductId, displayedScope],
  );

  const beginSelectorFlow = useCallback(
    async (product: BagProductInput, callbacks: BagInteractionCallbacks = {}) => {
      const scope = startScope();
      const status = await prepareBag(product.id, undefined, scope);
      scope.assert();
      if (bagFlow) {
        bagFlow.openSelector(product, status);
      } else {
        callbacks.onOpenSelector?.(status, product);
      }
      return status;
    },
    [bagFlow, prepareBag, startScope],
  );

  const beginCustomFlow = useCallback(
    async (product: BagProductInput, callbacks: BagInteractionCallbacks = {}) => {
      if (authStatus !== 'authenticated') {
        if (bagFlow) {
          const resume = () => {
            void beginCustomFlow(product, callbacks);
          };
          bagFlow.openAuthPrompt(product, 'OPEN_CUSTOM_FLOW', resume);
        } else {
          callbacks.onRequireAuth?.(product, 'OPEN_CUSTOM_FLOW');
        }
        toast.info('Please sign in to bag items.');
        return null;
      }
      const scope = startScope();
      const status = await prepareBag(product.id, undefined, scope);
      scope.assert();
      if (status.custom.alreadyBagged) {
        if (bagFlow) {
          bagFlow.openExistingBag(product, status);
        } else {
          callbacks.onOpenExistingBag?.(status, product);
        }
        return status;
      }
      if (!status.custom.available) {
        toast.error(status.ui.disabledReason || 'This product is not configured for custom bagging yet.');
        return status;
      }
      if (status.custom.fittingState === 'MISSING' || status.custom.fittingState === 'PARTIAL') {
        if (bagFlow) {
          bagFlow.openFittings(product, status);
        } else {
          callbacks.onOpenFittings?.(status, product);
        }
        return status;
      }
      if (
        status.ui.defaultAction === 'CONFIRM_STALE_FITTINGS' ||
        status.custom.requiresStaleConfirmation ||
        status.custom.freshnessState === 'STALE' ||
        status.custom.freshnessState === 'VERY_STALE'
      ) {
        if (bagFlow) {
          bagFlow.openStaleFittings(product, status);
        } else {
          callbacks.onOpenCustomFlow?.(status, product);
        }
        return status;
      }
      if (bagFlow) {
        bagFlow.openCustomFlow(product, status);
      } else {
        callbacks.onOpenCustomFlow?.(status, product);
      }
      return status;
    },
    [authStatus, bagFlow, prepareBag, toast,startScope],
  );

  const beginFittingsFlow = useCallback(
    async (product: BagProductInput, callbacks: BagInteractionCallbacks = {}) => {
      const scope = startScope();
      const status = await prepareBag(product.id, undefined, scope);
      scope.assert();
      if (bagFlow) {
        bagFlow.openFittings(product, status);
      } else {
        callbacks.onOpenFittings?.(status, product);
      }
      return status;
    },
    [bagFlow, prepareBag, startScope],
  );

  const bagProduct = useCallback(
    async (product: BagProductInput, callbacks: BagInteractionCallbacks & BagFlowBagOptions = {}) => {
      // Brand accounts are sellers only — never bag (project rule).
      const accountType = String((user as { type?: string } | null | undefined)?.type ?? '').toUpperCase();
      if (accountType === 'BRAND') {
        toast.info('Brand accounts cannot bag items. Use a buyer account to shop.');
        return null;
      }
      if (authStatus !== 'authenticated') {
        if (callbacks.suppressAuthPrompt) return null;
        if (bagFlow) {
          const resume = () => {
            void bagProduct(product, { ...callbacks, suppressAuthPrompt: true });
          };
          bagFlow.openAuthPrompt(product, 'DISABLED', resume);
        } else {
          callbacks.onRequireAuth?.(product, 'DISABLED');
        }
        toast.info('Please sign in to bag items.');
        return null;
      }

      const scope = startScope();
      const status = await prepareBag(product.id, undefined, scope);
      scope.assert();

      if (status.standard.inBag || status.custom.alreadyBagged) {
        if (bagFlow) {
          bagFlow.openExistingBag(product, status);
        } else {
          callbacks.onOpenExistingBag?.(status, product);
        }
        return { action: status.ui.defaultAction, status };
      }

      if (!status.canBag || status.ui.defaultAction === 'DISABLED') {
        toast.error(status.ui.disabledReason || 'This product cannot be bagged.');
        return { action: 'DISABLED' as const, status };
      }

      if (status.ui.defaultAction === 'ADD_STANDARD') {
        await addStandard({ productId: product.id, qty: 1 },scope);
        scope.assert();
        toast.success('Added to your bag');
        return { action: 'ADD_STANDARD' as const, status };
      }

      if (status.ui.defaultAction === 'OPEN_SELECTOR') {
        if (bagFlow) {
          bagFlow.openSelector(product, status);
        } else {
          callbacks.onOpenSelector?.(status, product);
        }
        return { action: 'OPEN_SELECTOR' as const, status };
      }

      if (status.ui.defaultAction === 'OPEN_FITTINGS') {
        if (bagFlow) {
          bagFlow.openFittings(product, status);
        } else {
          callbacks.onOpenFittings?.(status, product);
        }
        return { action: 'OPEN_FITTINGS' as const, status };
      }

      if (status.ui.defaultAction === 'CONFIRM_STALE_FITTINGS') {
        if (bagFlow) {
          bagFlow.openStaleFittings(product, status);
        } else {
          callbacks.onOpenCustomFlow?.(status, product);
        }
        return { action: 'CONFIRM_STALE_FITTINGS' as const, status };
      }

      if (!status.custom.available) {
        toast.error(status.ui.disabledReason || 'This product is not configured for custom bagging yet.');
        return { action: 'DISABLED' as const, status };
      }

      const fittingState = status?.custom?.fittingState;
      if (fittingState && fittingState !== 'COMPLETE' && fittingState !== 'NOT_REQUIRED') {
        if (fittingState === 'MISSING' || fittingState === 'PARTIAL') {
          if (bagFlow) {
            bagFlow.openFittings(product, status);
          } else {
            callbacks.onOpenFittings?.(status, product);
          }
          return { action: 'OPEN_FITTINGS' as const, status };
        } else {
          toast.error('Unable to verify your measurements at this time.');
          return { action: 'DISABLED' as const, status };
        }
      }

      if (bagFlow) {
        bagFlow.openCustomFlow(product, status);
      } else {
        callbacks.onOpenCustomFlow?.(status, product);
      }
      return { action: 'OPEN_CUSTOM_FLOW' as const, status };
    },
    [addStandard, authStatus, bagFlow, prepareBag, toast, user,startScope],
  );

  const bagSource = useCallback(
    async (
      source: { sourceType: BagSourceType; sourceId: string; name?: string },
      callbacks: BagInteractionCallbacks & BagFlowBagOptions = {},
    ) => {
      const product = {
        id: source.sourceId,
        name: source.name,
        sourceType: source.sourceType,
        sourceId: source.sourceId,
      };

      const accountType = String((user as { type?: string } | null | undefined)?.type ?? '').toUpperCase();
      if (accountType === 'BRAND') {
        toast.info('Brand accounts cannot bag items. Use a buyer account to shop.');
        return null;
      }

      if (authStatus !== 'authenticated') {
        if (callbacks.suppressAuthPrompt) return null;
        if (bagFlow) {
          const resume = () => {
            void bagSource(source, { ...callbacks, suppressAuthPrompt: true });
          };
          bagFlow.openAuthPrompt(product, 'DISABLED', resume);
        } else {
          callbacks.onRequireAuth?.(product, 'DISABLED');
        }
        toast.info('Please sign in to bag items.');
        return null;
      }

      const scope = startScope();
      const status = await prepareSourceBag(source.sourceType, source.sourceId, undefined, scope);
      scope.assert();

      if (status.standard.inBag || status.custom.alreadyBagged) {
        if (bagFlow) {
          bagFlow.openExistingBag(product, status);
        } else {
          callbacks.onOpenExistingBag?.(status, product);
        }
        return { action: status.ui.defaultAction, status };
      }

      if (!status.canBag || status.ui.defaultAction === 'DISABLED') {
        if (status.ui.disabledReason) {
          toast.info(status.ui.disabledReason);
        }
        return { action: 'DISABLED' as const, status };
      }

      if (status.ui.defaultAction === 'ADD_STANDARD') {
        if (source.sourceType !== 'PRODUCT') {
          toast.error('This design is not available for standard bagging.');
          return { action: 'DISABLED' as const, status };
        }
        await addStandard({ productId: source.sourceId, qty: 1 },scope);
        scope.assert();
        toast.success('Added to your bag');
        return { action: 'ADD_STANDARD' as const, status };
      }

      if (status.ui.defaultAction === 'OPEN_SELECTOR') {
        if (source.sourceType !== 'PRODUCT') {
          toast.error('This design is not available for standard bagging.');
          return { action: 'DISABLED' as const, status };
        }
        if (bagFlow) {
          bagFlow.openSelector(product, status);
        } else {
          callbacks.onOpenSelector?.(status, product);
        }
        return { action: 'OPEN_SELECTOR' as const, status };
      }

      if (status.ui.defaultAction === 'OPEN_FITTINGS') {
        if (bagFlow) {
          bagFlow.openFittings(product, status);
        } else {
          callbacks.onOpenFittings?.(status, product);
        }
        return { action: 'OPEN_FITTINGS' as const, status };
      }

      if (status.ui.defaultAction === 'CONFIRM_STALE_FITTINGS') {
        if (bagFlow) {
          bagFlow.openStaleFittings(product, status);
        } else {
          callbacks.onOpenCustomFlow?.(status, product);
        }
        return { action: 'CONFIRM_STALE_FITTINGS' as const, status };
      }

      if (!status.custom.available) {
        toast.error(status.ui.disabledReason || 'This source is not configured for custom bagging yet.');
        return { action: 'DISABLED' as const, status };
      }

      const fittingState = status?.custom?.fittingState;
      if (fittingState && fittingState !== 'COMPLETE' && fittingState !== 'NOT_REQUIRED') {
        if (fittingState === 'MISSING' || fittingState === 'PARTIAL') {
          if (bagFlow) {
            bagFlow.openFittings(product, status);
          } else {
            callbacks.onOpenFittings?.(status, product);
          }
          return { action: 'OPEN_FITTINGS' as const, status };
        } else {
          toast.error('Unable to verify your measurements at this time.');
          return { action: 'DISABLED' as const, status };
        }
      }

      if (bagFlow) {
        bagFlow.openCustomFlow(product, status);
      } else {
        callbacks.onOpenCustomFlow?.(status, product);
      }
      return { action: 'OPEN_CUSTOM_FLOW' as const, status };
    },
    [addStandard, authStatus, bagFlow, prepareSourceBag, toast, user,startScope],
  );

  const clearBagStatus = useCallback((productId: string) => {
    setStatusByProductId((prev) => {
      if (!prev[productId]) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    setErrorByProductId((prev) => {
      if (!prev[productId]) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }, []);

  const counts = useMemo(() => {
    const standardCount = globalBagCount.standardQuantity ?? (displayedScope ? standardCart?.totalQuantity : 0) ?? 0;
    const customCount = globalBagCount.customLineCount ?? (displayedScope ? customBag?.total : 0) ?? 0;
    return {
      standardCount,
      customCount,
      combinedCount: globalBagCount.combinedCount ?? standardCount + customCount,
      standardQuantity: standardCount,
      customLineCount: customCount,
    };
  }, [customBag?.total, globalBagCount, standardCart?.totalQuantity, displayedScope]);

  return {
    standardCart: displayedScope ? standardCart : null,
    customBag: displayedScope ? customBag : null,
    counts,
    statusByProductId: displayedScope ? statusByProductId : {},
    statusBySourceKey: displayedScope ? statusBySourceKey : {},
    loadingByProductId: displayedScope ? loadingByProductId : {},
    errorByProductId: displayedScope ? errorByProductId : {},
    refreshBagState,
    refreshGlobalBagCount,
    prepareBag,
    prepareSourceBag,
    addStandard,
    addCustomOrder,
    clearBagStatus,
    getStatus,
    getSourceStatus,
    getBagAction,
    getPulseStatus,
    beginSelectorFlow,
    beginCustomFlow,
    beginFittingsFlow,
    bagProduct,
    bagSource,
  };
}

export default useMobileBagging;
