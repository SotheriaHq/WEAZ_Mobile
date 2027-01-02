import type { QueryClient } from '@tanstack/react-query';
import { brandApi } from '@/src/api/BrandApi';
import { getApiEnvironmentKey, getApiSecurityIdentity, getApiSessionScope } from '@/src/api/httpClient';
import type { AuthUser } from '@/src/auth/AuthContext';
import { getActiveBrandId, hasActiveBrandMembership } from '@/src/auth/brandAccess';
import { queryKeys } from '@/src/query/queryKeys';
import { isSessionReadDenied } from '@/src/query/warmReadPolicy';

const STORE_STATUS_STALE_TIME_MS = 60_000;
export type StoreSetupScope = {
  actorId: string|null; brandId: string|null; identity: string|null;
  sessionScope: number; environment: string;
};
export function captureStoreSetupScope(actorId?:string|null, brandId?:string|null):StoreSetupScope {
  return { actorId:actorId??null, brandId:brandId??null, identity:getApiSecurityIdentity(),
    sessionScope:getApiSessionScope(), environment:getApiEnvironmentKey() };
}
export function isCurrentStoreSetupScope(scope:StoreSetupScope):boolean {
  return Boolean(scope.actorId && scope.identity && scope.identity.split(':')[0]===scope.actorId &&
    scope.identity===getApiSecurityIdentity() && scope.sessionScope===getApiSessionScope() &&
    scope.environment===getApiEnvironmentKey());
}
export function storeSetupStatusKey(scope:StoreSetupScope) {
  // Process-local, private root. Logout removes it; a different identity,
  // workspace, environment or auth generation cannot reuse a previous result.
  return [...queryKeys.store.status(scope.actorId, scope.brandId), scope.identity, scope.sessionScope, scope.environment] as const;
}
export function storeSetupStatusOptions(scope:StoreSetupScope) {
  return {
    queryKey:storeSetupStatusKey(scope),
    staleTime:STORE_STATUS_STALE_TIME_MS,
    retry:(failures:number,error:unknown)=>failures<1 && !isSessionReadDenied(error) && isCurrentStoreSetupScope(scope),
    queryFn:async ({signal}:{signal:AbortSignal})=>{
      if(signal?.aborted || !isCurrentStoreSetupScope(scope))throw Error('Store setup scope changed.');
      const data=await brandApi.getStoreStatus({signal,_authScope:scope.sessionScope,_securityIdentity:scope.identity!});
      if(signal?.aborted || !isCurrentStoreSetupScope(scope))throw Error('Store setup scope changed.');
      if(!data || (scope.brandId && data.brandId!==scope.brandId)||typeof data.isSetupComplete!=='boolean')throw Error('Store setup status is incomplete. Please retry.');
      return data;
    },
  };
}
/** Called only after a server-validated sign-in/profile. No handoff, no WebView,
 * no persistence, and never awaited by the authentication path. The tab
 * observer and this prefetch share the identical scoped QueryClient flight. */
export function prefetchVerifiedStudioStatus(client:QueryClient,user:AuthUser):void {
  try {
    const brandId=getActiveBrandId(user);
    if(user.type!=='BRAND'||!brandId||!hasActiveBrandMembership(user))return;
    const scope=captureStoreSetupScope(user.id,brandId);
    if(!isCurrentStoreSetupScope(scope))return;
    void client.prefetchQuery(storeSetupStatusOptions(scope)).catch(()=>undefined);
  } catch { /* Optional warm-up must never fail sign-in. */ }
}
