import { getApiSecurityIdentity, getApiSessionScope, type SessionRequestConfig } from '@/src/api/httpClient';

export function captureEmailPreferenceAuthority(actorId: string | undefined, signal: AbortSignal) {
  const identity = getApiSecurityIdentity();
  const scope = getApiSessionScope();
  if (!actorId || !identity || identity.split(':')[0] !== actorId || signal.aborted) return null;
  const config: SessionRequestConfig = { _securityIdentity: identity, _authScope: scope, signal };
  return { config, isCurrent: () => !signal.aborted && getApiSecurityIdentity() === identity && getApiSessionScope() === scope };
}
