import { apiClient, getApiSecurityIdentity, getApiSessionScope, type SessionRequestConfig } from './httpClient';
type Claim = { seen: true; claimed: boolean };
let pending: { actor: string; scope: number; promise: Promise<Claim | null> } | null = null;

export function claimRunwayGuide(actor: string): Promise<Claim | null> {
  const scope = getApiSessionScope();
  const identity = getApiSecurityIdentity();
  if (!identity || identity.split(':')[0] !== actor) return Promise.resolve(null);
  if (pending?.actor === actor && pending.scope === scope) return pending.promise;
  const config: SessionRequestConfig = { _authScope: scope, _securityIdentity: identity };
  const promise = apiClient.post('/users/me/runway-guide/mark', undefined, config)
    .then(response => {
      if (scope !== getApiSessionScope() || identity !== getApiSecurityIdentity()) return null;
      const result = response.data?.data ?? response.data;
      return result?.seen === true && typeof result.claimed === 'boolean' ? result as Claim : null;
    }).catch(() => null);
  pending = { actor, scope, promise };
  void promise.then(() => { if (pending?.promise === promise) pending = null; });
  return promise;
}
