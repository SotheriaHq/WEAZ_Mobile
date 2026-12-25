import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { router, usePathname } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';
import * as SecureStore from 'expo-secure-store';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/src/auth/AuthContext';
import {captureBagSessionScope,type BagSessionScope} from './bagSessionScope';
import { hasActiveBrandMembership } from '@/src/auth/brandAccess';
import { useToast } from '@/src/toast/ToastContext';
import type { ProductBagStatus } from '@/src/api/StoreApi';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import ProductBagSelectorSheet from '@/components/bagging/ProductBagSelectorSheet';
import BagFittingsSheet from '@/components/bagging/BagFittingsSheet';
import BagSummarySheet from '@/components/bagging/BagSummarySheet';
import CustomBagSheet from '@/components/bagging/CustomBagSheet';
import MyBagSheet from '@/components/bagging/MyBagSheet';
import StaleFittingConfirmationSheet from '@/components/bagging/StaleFittingConfirmationSheet';
import { useBagCount } from '@/src/features/bagging/BagCountContext';
import { baggingService } from '@/src/services/bagging';
import type { BagSourceType } from '@/src/api/StoreApi';
import { BagFlowContext } from '@/src/features/bagging/BagFlowContext';
import {
  clearDeliveryAddressCache,
  warmDeliveryAddressCache,
} from '@/src/features/delivery/deliveryAddressCache';
import type { BagFlowProductInput } from '@/src/features/bagging/BagFlowContext';
import { useCommitCost } from '@/src/perf/commitCost';

export { useBagFlow } from '@/src/features/bagging/BagFlowContext';

type BagProductInput = BagFlowProductInput;

type BagFlowTarget = {
  product: BagProductInput;
  status: ProductBagStatus;
};

type PendingAuthResume = {
  product: BagProductInput;
  action: BagDefaultAction;
  returnPath: string;
  resume?: () => void | Promise<void>;
};

type BagDefaultAction = ProductBagStatus['ui']['defaultAction'];

type PendingBagAction = {
  productId: string;
  productName?: string;
  sourceType?: BagSourceType;
  sourceId?: string;
  intendedAction: BagDefaultAction;
  returnPath: string;
};

const PENDING_BAG_ACTION_KEY = 'wiez.pendingBagAction.v1';

export function BagFlowProvider({ children }: { children: React.ReactNode }) {
  useCommitCost('P:BagFlow');
  const pathname = usePathname();
  const { status: authStatus, user } = useAuth();
  const renderScope=captureBagSessionScope(authStatus==='authenticated' ? user?.id??null : null);
  const priorFlowScope=useRef({key:renderScope.key,authStatus});
  const skippedResumeScope=useRef<string|null>(null);
  const currentFlow=priorFlowScope.current.key===renderScope.key && renderScope.current();
  /**
   * Brands do not shop.
   *
   * Guarding here rather than at each button is deliberate: every bag surface in
   * the app — the island Bag tab, "Bag it" on a product card, the custom-order
   * flow, the fittings sheets — opens through this provider. One refusal here
   * cannot be routed around by a screen that forgets to check, and a brand who
   * reaches a bag by deep link or stale UI still cannot open it. A brand tapping
   * Bag used to land in their own checkout and from there on the *buyer* orders
   * screen, which is not their orders at all.
   */
  const isBrandAccount = hasActiveBrandMembership(user);
  const toast = useToast();
  const { refreshGlobalBagCount } = useBagCount();

  const [selectorTarget, setSelectorTarget] = useState<BagFlowTarget | null>(null);
  const [customTarget, setCustomTarget] = useState<BagFlowTarget | null>(null);
  const [fittingsTarget, setFittingsTarget] = useState<BagFlowTarget | null>(null);
  const [staleTarget, setStaleTarget] = useState<BagFlowTarget | null>(null);
  /**
   * The custom sheet was reached by saving fittings first. Both sheets then say
   * which step they are, so "save your measurements" and "custom order" read as
   * one flow rather than two unrelated sheets asking for the same numbers.
   */
  const [customAfterFittings, setCustomAfterFittings] = useState(false);
  const [summaryTarget, setSummaryTarget] = useState<BagFlowTarget | null>(null);
  const [myBagVisible, setMyBagVisible] = useState(false);
  const [pendingAuth, setPendingAuth] = useState<PendingAuthResume | null>(null);

  const pendingResumeRef = useRef<PendingAuthResume | null>(null);

  // The address is on the account before anyone presses Bag it. Load it with
  // the session so the custom sheet opens on the saved address, or on the
  // profile fields, and never on a loading row that then dismisses.
  useEffect(() => {
    if (authStatus !== 'authenticated') {
      clearDeliveryAddressCache();
      return;
    }
    clearDeliveryAddressCache();
    void warmDeliveryAddressCache();
  }, [authStatus,user?.id,renderScope.key]);

  const closeActiveFlow = useCallback(() => {
    setCustomAfterFittings(false);
    setSelectorTarget(null);
    setCustomTarget(null);
    setFittingsTarget(null);
    setStaleTarget(null);
    setSummaryTarget(null);
    setMyBagVisible(false);
    setPendingAuth(null);
    pendingResumeRef.current = null;
    void SecureStore.deleteItemAsync(PENDING_BAG_ACTION_KEY).catch(() => undefined);
  }, []);

  const flowTargets = [renderScope.key,selectorTarget,customTarget,fittingsTarget,staleTarget,summaryTarget,myBagVisible,pendingAuth];
  const flowRender=useRef({targets:flowTargets,generation:0});
  if (flowTargets.some((target,index)=>target!==flowRender.current.targets[index])) {
    flowRender.current={targets:flowTargets,generation:flowRender.current.generation+1};
  }
  const closeGeneration=flowRender.current.generation;
  const closeRenderedFlow=useCallback(()=>{
    if(!renderScope.current() || flowRender.current.generation!==closeGeneration)return;
    closeActiveFlow();
  },[renderScope.key,closeGeneration,closeActiveFlow]);

  useEffect(()=>{
    if(authStatus==='loading')return;
    const previous=priorFlowScope.current;
    priorFlowScope.current={key:renderScope.key,authStatus};
    if(previous.key!==renderScope.key && previous.authStatus==='authenticated') {
      skippedResumeScope.current=renderScope.key;
      closeActiveFlow();
    }
  },[authStatus,renderScope.key,closeActiveFlow]);

  const routeResolvedStatus = useCallback(
    async (
      product: BagProductInput,
      status: ProductBagStatus,
      intendedAction?: BagDefaultAction,
      scope: BagSessionScope = renderScope,
    ) => {
      scope.assert();
      setPendingAuth(null);
      setSelectorTarget(null);
      setCustomTarget(null);
      setFittingsTarget(null);
      setStaleTarget(null);
      setSummaryTarget(null);
      setMyBagVisible(false);

      if (status.standard.inBag || status.custom.alreadyBagged) {
        setSummaryTarget({ product, status });
        return;
      }

      const action = intendedAction && intendedAction !== 'DISABLED'
        ? intendedAction
        : status.ui.defaultAction;

      if (!status.canBag || action === 'DISABLED') {
        toast.error(status.ui.disabledReason || 'This product cannot be bagged.');
        return;
      }

      if (action === 'ADD_STANDARD') {
        if ((status.sourceType ?? product.sourceType ?? 'PRODUCT') !== 'PRODUCT') {
          toast.error('This design is not available for standard bagging.');
          return;
        }
        await baggingService.addStandard({ productId: product.id, qty: 1 },scope.config);
        scope.assert();
        const nextStatus = await baggingService.prepareBag(product.id,scope.config);
        scope.assert();
        await refreshGlobalBagCount({ forceRefresh: true, scope });
        scope.assert();
        toast.success('Added to your bag');
        setSummaryTarget({ product, status: nextStatus });
        return;
      }

      if (action === 'OPEN_SELECTOR') {
        setSelectorTarget({ product, status });
        return;
      }

      if (action === 'OPEN_FITTINGS') {
        setFittingsTarget({ product, status });
        return;
      }

      if (
        action === 'CONFIRM_STALE_FITTINGS' ||
        status.custom.freshnessState === 'STALE' ||
        status.custom.freshnessState === 'VERY_STALE' ||
        status.custom.requiresStaleConfirmation
      ) {
        setStaleTarget({ product, status });
        return;
      }

      if (action === 'OPEN_CUSTOM_FLOW') {
        if (!status.custom.available || !status.custom.configurationId) {
          toast.error(status.ui.disabledReason || 'This product is not configured for custom bagging yet.');
          return;
        }
        if (status.custom.fittingState === 'MISSING' || status.custom.fittingState === 'PARTIAL') {
          setFittingsTarget({ product, status });
          return;
        }
        setCustomTarget({ product, status });
      }
    },
    [refreshGlobalBagCount, toast,renderScope.key],
  );

  const resumePersistedBagAction = useCallback(async () => {
    const scope=renderScope;
    if(!scope.current() || authStatus!=='authenticated' || isBrandAccount)return false;
    const serialized = await SecureStore.getItemAsync(PENDING_BAG_ACTION_KEY);
    if(!scope.current())return false;
    if (!serialized) return false;

    let pending: PendingBagAction | null = null;
    try {
      pending = JSON.parse(serialized) as PendingBagAction;
    } catch {
      await SecureStore.deleteItemAsync(PENDING_BAG_ACTION_KEY);
      return false;
    }

    if (!pending?.productId) {
      await SecureStore.deleteItemAsync(PENDING_BAG_ACTION_KEY);
      return false;
    }

    await SecureStore.deleteItemAsync(PENDING_BAG_ACTION_KEY);
    scope.assert();
    const product = {
      id: pending.productId,
      name: pending.productName,
      sourceType: pending.sourceType,
      sourceId: pending.sourceId,
    };
    const status = pending.sourceType && pending.sourceId && pending.sourceType !== 'PRODUCT'
      ? await baggingService.prepareSourceBag(pending.sourceType, pending.sourceId,scope.config)
      : await baggingService.prepareBag(pending.productId,scope.config);
    scope.assert();
    await routeResolvedStatus(product, status, pending.intendedAction,scope);
    return true;
  }, [routeResolvedStatus,renderScope.key,authStatus,isBrandAccount]);

  /**
   * Closes every bag surface and refuses the request. Returns true when it
   * handled things, so each opener can bail in one line.
   */
  const refuseForBrandAccount = useCallback(() => {
    if (!isBrandAccount) return false;
    setPendingAuth(null);
    setSelectorTarget(null);
    setCustomTarget(null);
    setFittingsTarget(null);
    setStaleTarget(null);
    setSummaryTarget(null);
    setMyBagVisible(false);
    toast.info('Brand accounts sell on ARU — shopping is a personal account feature.');
    return true;
  }, [isBrandAccount, toast]);

  const openSelector = useCallback((product: BagProductInput, status: ProductBagStatus) => {
    if (!renderScope.current() || authStatus!=='authenticated' || refuseForBrandAccount()) return;
    setPendingAuth(null);
    setCustomTarget(null);
    setFittingsTarget(null);
    setStaleTarget(null);
    setSummaryTarget(null);
    setMyBagVisible(false);
    setSelectorTarget({ product, status });
  }, [refuseForBrandAccount,renderScope.key,authStatus]);

  const openCustomFlow = useCallback((product: BagProductInput, status: ProductBagStatus) => {
    if (!renderScope.current() || authStatus!=='authenticated' || refuseForBrandAccount()) return;
    setPendingAuth(null);
    setSelectorTarget(null);
    setFittingsTarget(null);
    setStaleTarget(null);
    setSummaryTarget(null);
    setMyBagVisible(false);

    if (!status.custom.available || !status.custom.configurationId) {
      toast.error(status.ui.disabledReason || 'This product is not configured for custom bagging yet.');
      return;
    }
    if (status.custom.fittingState === 'MISSING' || status.custom.fittingState === 'PARTIAL') {
      setFittingsTarget({ product, status });
      return;
    }
    if (
      status.custom.freshnessState === 'STALE' ||
      status.custom.freshnessState === 'VERY_STALE' ||
      status.custom.requiresStaleConfirmation
    ) {
      setStaleTarget({ product, status });
      return;
    }

    setCustomTarget({ product, status });
  }, [refuseForBrandAccount, toast,renderScope.key,authStatus]);

  const openFittings = useCallback((product: BagProductInput, status: ProductBagStatus) => {
    if (!renderScope.current() || authStatus!=='authenticated' || refuseForBrandAccount()) return;
    setPendingAuth(null);
    setSelectorTarget(null);
    setCustomTarget(null);
    setStaleTarget(null);
    setSummaryTarget(null);
    setMyBagVisible(false);
    setFittingsTarget({ product, status });
  }, [refuseForBrandAccount,renderScope.key,authStatus]);

  const openStaleFittings = useCallback((product: BagProductInput, status: ProductBagStatus) => {
    if (!renderScope.current() || authStatus!=='authenticated' || refuseForBrandAccount()) return;
    setPendingAuth(null);
    setSelectorTarget(null);
    setCustomTarget(null);
    setFittingsTarget(null);
    setSummaryTarget(null);
    setMyBagVisible(false);
    setStaleTarget({ product, status });
  }, [refuseForBrandAccount,renderScope.key,authStatus]);

  /**
   * Read through a ref, never as a dependency.
   *
   * `openAuthPrompt` once listed `pathname` in its deps, which minted a new
   * context `value` on EVERY navigation. Market and Runway read this context
   * and stay mounted behind the tabs, so each tab press re-rendered both — the
   * device capture of 2026-10-15 measured Market alone at 400-1250ms per press,
   * on tabs it was not even showing. The path is only needed at the moment the
   * prompt opens, so a ref gives the same answer without the broadcast.
   */
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const openAuthPrompt = useCallback(
    (product: BagProductInput, action: BagDefaultAction, resume?: () => void | Promise<void>) => {
      if(!renderScope.current() || authStatus==='authenticated')return;
      setSelectorTarget(null);
      setCustomTarget(null);
      setFittingsTarget(null);
      setStaleTarget(null);
      setSummaryTarget(null);
      setMyBagVisible(false);
      const pathname = pathnameRef.current;
      const nextPending = { product, action, returnPath: pathname, resume };
      setPendingAuth(nextPending);
      pendingResumeRef.current = nextPending;
      const serialized: PendingBagAction = {
        productId: product.id,
        productName: product.name,
        sourceType: product.sourceType,
        sourceId: product.sourceId,
        intendedAction: action,
        returnPath: pathname,
      };
      void SecureStore.setItemAsync(PENDING_BAG_ACTION_KEY, JSON.stringify(serialized)).catch(() => undefined);
      toast.info('Please sign in to bag items.');
    },
    [toast,renderScope.key,authStatus],
  );

  const openExistingBag = useCallback((product: BagProductInput, status: ProductBagStatus) => {
    if (!renderScope.current() || authStatus!=='authenticated' || refuseForBrandAccount()) return;
    setPendingAuth(null);
    setSelectorTarget(null);
    setCustomTarget(null);
    setFittingsTarget(null);
    setStaleTarget(null);
    setSummaryTarget({ product, status });
    setMyBagVisible(false);
  }, [refuseForBrandAccount,renderScope.key,authStatus]);

  const openMyBag = useCallback(() => {
    // The island only offers Bag to shoppers; this holds for any other caller.
    if (authStatus !== 'authenticated' || !user || !renderScope.current()) return;
    if (refuseForBrandAccount()) return;
    setPendingAuth(null);
    setSelectorTarget(null);
    setCustomTarget(null);
    setFittingsTarget(null);
    setStaleTarget(null);
    setSummaryTarget(null);
    setMyBagVisible(true);
    void refreshGlobalBagCount();
  }, [authStatus, refreshGlobalBagCount, refuseForBrandAccount, user,renderScope.key]);

  useEffect(() => {
    pendingResumeRef.current = pendingAuth;
  }, [pendingAuth]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || !renderScope.current() || skippedResumeScope.current===renderScope.key) return;
    if (isBrandAccount) { closeActiveFlow(); return; }
    const scope=renderScope;
    const resume = pendingResumeRef.current;
    pendingResumeRef.current = null;
    setPendingAuth(null);

    void resumePersistedBagAction()
      .then((handled) => {
        if (scope.current() && !handled && resume?.resume) {
          return Promise.resolve(resume.resume());
        }
        return undefined;
      })
      .catch(() => undefined);
  }, [authStatus, resumePersistedBagAction,renderScope.key,isBrandAccount,closeActiveFlow]);

  const value = useMemo(
    () => ({
      isMyBagOpen: currentFlow && myBagVisible,
      openSelector,
      openCustomFlow,
      openFittings,
      openStaleFittings,
      openAuthPrompt,
      openExistingBag,
      openMyBag,
      closeActiveFlow: closeRenderedFlow,
    }),
    [closeRenderedFlow, myBagVisible, currentFlow, openAuthPrompt, openCustomFlow, openExistingBag, openFittings, openMyBag, openSelector, openStaleFittings],
  );

  return (
    <BagFlowContext.Provider value={value}>
      {children}

      <ProductBagSelectorSheet
        visible={currentFlow && Boolean(selectorTarget)}
        product={currentFlow ? selectorTarget?.product ?? null : null}
        status={currentFlow ? selectorTarget?.status ?? null : null}
        onClose={closeRenderedFlow}
        onRequireFittings={(product, status) => {
          if(!currentFlow || !renderScope.current())return;
          setSelectorTarget(null);
          setFittingsTarget({ product, status });
        }}
        onRequireStaleConfirmation={(product, status) => {
          if(!currentFlow || !renderScope.current())return;
          setSelectorTarget(null);
          setStaleTarget({ product, status });
        }}
      />

      <BagFittingsSheet
        visible={currentFlow && Boolean(fittingsTarget)}
        product={currentFlow ? fittingsTarget?.product ?? null : null}
        status={currentFlow ? fittingsTarget?.status ?? null : null}
        onClose={closeRenderedFlow}
        onResolved={(nextStatus) => {
          if (!currentFlow || !renderScope.current() || !fittingsTarget) return;
          setCustomAfterFittings(true);
          void routeResolvedStatus(fittingsTarget.product, nextStatus);
        }}
      />

      <StaleFittingConfirmationSheet
        visible={currentFlow && Boolean(staleTarget)}
        product={currentFlow ? staleTarget?.product ?? null : null}
        status={currentFlow ? staleTarget?.status ?? null : null}
        onClose={closeRenderedFlow}
        onUpdateFittings={() => {
          if (!currentFlow || !renderScope.current() || !staleTarget) return;
          setStaleTarget(null);
          setFittingsTarget(staleTarget);
        }}
        onContinue={() => {
          if (!currentFlow || !renderScope.current() || !staleTarget) return;
          const target = staleTarget;
          const scope=renderScope;
          setStaleTarget(null);
          if (target.status.standard.enabled && !target.status.custom.configurationId) {
            void baggingService
              .addStandard({
                productId: target.product.id,
                qty: target.product.quantity ?? 1,
                size: target.product.selectedSize ?? undefined,
                color: target.product.selectedColor ?? undefined,
                measurementOverrideAccepted: true,
              },scope.config)
              .then(async () => {
                if(!scope.current())return;
                await refreshGlobalBagCount({ forceRefresh: true,scope });
                if(!scope.current())return;
                toast.success('Added to your bag');
                setSummaryTarget({ product: target.product, status: target.status });
              })
              .catch((error) => {
                if(!scope.current())return;
                const message =
                  error instanceof Error && error.message.trim()
                    ? error.message
                    : 'Unable to bag with saved fittings.';
                toast.error(message);
              });
            return;
          }
          setCustomTarget(target);
        }}
      />

      <CustomBagSheet
        visible={currentFlow && Boolean(customTarget)}
        product={currentFlow ? customTarget?.product ?? null : null}
        status={currentFlow ? customTarget?.status ?? null : null}
        afterFittings={customAfterFittings}
        onClose={closeRenderedFlow}
        onCompleted={(nextStatus) => {
          if (!currentFlow || !renderScope.current() || !customTarget) return;
          setCustomAfterFittings(false);
          setCustomTarget(null);
          setSummaryTarget({ product: customTarget.product, status: nextStatus });
        }}
      />

      <BagSummarySheet
        visible={currentFlow && Boolean(summaryTarget)}
        product={currentFlow ? summaryTarget?.product ?? null : null}
        status={currentFlow ? summaryTarget?.status ?? null : null}
        onClose={closeRenderedFlow}
      />

      <MyBagSheet
        visible={currentFlow && myBagVisible}
        onClose={closeRenderedFlow}
      />

      <AppBottomSheet
        visible={Boolean(pendingAuth)}
        title="Sign in to continue bagging"
        subtitle={pendingAuth ? `${pendingAuth.product.name || 'This item'} needs your account so we can save it to your bag.` : undefined}
        onClose={closeRenderedFlow}
        showCloseButton
        scrollable={false}
        footer={
          <View style={styles.authFooter}>
            <Button
              title="Sign in"
              onPress={() => {
                drillDownPush({
                  pathname: '/login',
                  params: {
                    reason: 'auth_required',
                    next: pathname,
                  },
                });
              }}
            />
            <Button
              title="Create account"
              variant="secondary"
              onPress={() => {
                drillDownPush({
                  pathname: '/signup',
                  params: {
                    reason: 'auth_required',
                    next: pathname,
                  },
                });
              }}
            />
            <AppText variant="caption" tone="muted">
              Your bag action will continue automatically after you sign in.
            </AppText>
          </View>
        }
      >
        <View style={styles.authBody}>
          <AppText variant="body">{pendingAuth?.product.name || 'This item'} will wait here until you finish signing in.</AppText>
        </View>
      </AppBottomSheet>
    </BagFlowContext.Provider>
  );
}

export default BagFlowProvider;

const styles = StyleSheet.create({
  authBody: {
    gap: 12,
  },
  authFooter: {
    gap: 8,
  },
});
