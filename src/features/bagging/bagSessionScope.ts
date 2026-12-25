import {getApiSecurityIdentity,getApiSessionScope,type SessionRequestConfig} from '@/src/api/httpClient';
export type BagSessionScope = { key: string; config: SessionRequestConfig; current(): boolean; assert(): void };
export class BagSessionChanged extends Error { constructor() { super('Your sign-in changed. Open your bag again.'); } }
export function captureBagSessionScope(expectedActor?: string | null): BagSessionScope {
  const authScope=getApiSessionScope(), identity=getApiSecurityIdentity();
  const approved=expectedActor===undefined || (expectedActor===null ? identity===null : identity?.split(':')[0]===expectedActor);
  const current=()=>approved && authScope===getApiSessionScope() && identity===getApiSecurityIdentity();
  return {key:JSON.stringify([authScope,identity]),config:{_authScope:authScope,...(identity ? {_securityIdentity:identity}: {})},current,
    assert(){if(!current())throw new BagSessionChanged();}};
}
