import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/src/auth/AuthContext';
import type { BagCount } from '@/src/api/StoreApi';
import { queryClient, WIEZ_COUNT_STALE_TIME_MS } from '@/src/query/queryClient';
import { queryKeys } from '@/src/query/queryKeys';
import { baggingService } from '@/src/services/bagging';
import {captureBagSessionScope,type BagSessionScope} from './bagSessionScope';
import { useCommitCost } from '@/src/perf/commitCost';

const EMPTY_BAG_COUNT: BagCount = {
  standardQuantity: 0,
  customLineCount: 0,
  combinedCount: 0,
};

type BagCountContextValue = {
  count: BagCount;
  loading: boolean;
  refreshGlobalBagCount: (options?: { forceRefresh?: boolean; scope?: BagSessionScope }) => Promise<BagCount>;
};

const BagCountContext = createContext<BagCountContextValue | null>(null);

export function BagCountProvider({ children }: { children: React.ReactNode }) {
  useCommitCost('P:BagCount');
  const { status, user } = useAuth();
  const renderScope = captureBagSessionScope(status === 'authenticated' ? user?.id ?? null : null);
  const bagCountQueryKey = useMemo(() => [...queryKeys.store.bagCount(user?.id), renderScope.key] as const, [user?.id,renderScope.key]);
  const [frame,setFrame] = useState<{key:string;count:BagCount;loading:boolean}>(() => ({
    key:renderScope.key,
    count:status==='authenticated' && renderScope.current() ? queryClient.getQueryData<BagCount>(bagCountQueryKey) ?? EMPTY_BAG_COUNT : EMPTY_BAG_COUNT,
    loading:false,
  }));
  const frameRef=useRef(frame); frameRef.current=frame;
  const inflightRefreshRef = useRef<{key:string;request:Promise<BagCount>}|null>(null);
  const lastRefreshAttemptAtRef = useRef<{key:string;at:number}>({key:renderScope.key,at:0});
  const lastKey=useRef(bagCountQueryKey);
  useEffect(()=>{
    const previous=lastKey.current;
    if(previous!==bagCountQueryKey){
      lastKey.current=bagCountQueryKey;
      queryClient.removeQueries({queryKey:previous,exact:true});
    }
  },[bagCountQueryKey]);
  const count=frame.key===renderScope.key && status==='authenticated' && renderScope.current() ? frame.count : EMPTY_BAG_COUNT;
  const loading=frame.key===renderScope.key && renderScope.current() && frame.loading;

  const refreshGlobalBagCount = useCallback(async (options?: { forceRefresh?: boolean; scope?:BagSessionScope }) => {
    const scope=options?.scope ?? renderScope;
    if (!scope.current() || scope.key!==renderScope.key || status!=='authenticated') return EMPTY_BAG_COUNT;
    if (options?.forceRefresh) {
      const previous=inflightRefreshRef.current;
      if(previous?.key===scope.key) await previous.request;
      if (!scope.current()) return EMPTY_BAG_COUNT;
      await queryClient.invalidateQueries({ queryKey: bagCountQueryKey, exact: true });
      if (!scope.current()) return EMPTY_BAG_COUNT;
    }
    if (inflightRefreshRef.current?.key===scope.key) return inflightRefreshRef.current.request;
    lastRefreshAttemptAtRef.current={key:scope.key,at:Date.now()};
    setFrame(previous=>({key:scope.key,count:previous.key===scope.key?previous.count:EMPTY_BAG_COUNT,loading:true}));
    const request = (async () => {
      try {
        const nextCount = await queryClient.fetchQuery({
          queryKey: bagCountQueryKey,
          queryFn: async ()=>{scope.assert();const next=await baggingService.getBagCount(scope.config);scope.assert();return next;},
          staleTime: WIEZ_COUNT_STALE_TIME_MS,
        });
        if (!scope.current()) return EMPTY_BAG_COUNT;
        setFrame({key:scope.key,count:nextCount,loading:false});
        return nextCount;
      } catch {
        if (!scope.current()) return EMPTY_BAG_COUNT;
        const fallback = queryClient.getQueryData<BagCount>(bagCountQueryKey)
          ?? (frameRef.current.key===scope.key ? frameRef.current.count : EMPTY_BAG_COUNT);
        setFrame({key:scope.key,count:fallback,loading:false});
        return fallback;
      }
    })();
    inflightRefreshRef.current={key:scope.key,request};
    void request.finally(()=>{
      if(inflightRefreshRef.current?.request===request)inflightRefreshRef.current=null;
    }).catch(()=>undefined);
    return request;
  }, [bagCountQueryKey,status,renderScope.key]);

  useEffect(() => {
    if (status !== 'authenticated') {
      inflightRefreshRef.current=null;
      setFrame({key:renderScope.key,count:EMPTY_BAG_COUNT,loading:false});
      queryClient.removeQueries({ queryKey: ['store', 'bagCount'] });
      return;
    }
    void refreshGlobalBagCount();
  }, [refreshGlobalBagCount, status, user?.id,renderScope.key]);

  useEffect(() => {
    if (status !== 'authenticated') return undefined;

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        if (lastRefreshAttemptAtRef.current.key===renderScope.key && Date.now() - lastRefreshAttemptAtRef.current.at < WIEZ_COUNT_STALE_TIME_MS) {
          return;
        }
        void refreshGlobalBagCount();
      }
    });

    return () => subscription.remove();
  }, [refreshGlobalBagCount, status,renderScope.key]);

  const value = useMemo(
    () => ({
      count,
      loading,
      refreshGlobalBagCount,
    }),
    [count, loading, refreshGlobalBagCount],
  );

  return <BagCountContext.Provider value={value}>{children}</BagCountContext.Provider>;
}

export function useBagCount() {
  const context = useContext(BagCountContext);
  if (!context) {
    return {
      count: EMPTY_BAG_COUNT,
      loading: false,
      refreshGlobalBagCount: async () => EMPTY_BAG_COUNT,
    };
  }
  return context;
}
