import { apiClient, getApiSecurityIdentity } from '@/src/api/httpClient';
import { SecurityVerificationCancelled } from '@/src/auth/securityChallenge';

export async function verifyStudioParentSession(parentSessionId: string, signal: AbortSignal): Promise<void> {
  const identity = getApiSecurityIdentity();
  if (!identity || identity.split(':')[1] !== parentSessionId || signal.aborted)
    throw new SecurityVerificationCancelled('This is not the flagged phone session. Sign in on the correct phone.');
  await apiClient.get('/auth/profile', { signal, params: { _verifyPhoneSession: Date.now().toString() },
    headers: { 'Cache-Control': 'no-cache' } });
  if (signal.aborted || getApiSecurityIdentity() !== identity) throw new SecurityVerificationCancelled();
}
