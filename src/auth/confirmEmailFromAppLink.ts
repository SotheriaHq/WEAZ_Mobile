import { env } from '@/src/config/env';

type Result = { verified?: boolean; message?: string; accountMatches?: boolean };

export async function confirmEmailFromAppLink(token: string, expectedAccountId?: string): Promise<Result> {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 15_000);
  try {
    const response = await fetch(`${env.apiBaseUrl.replace(/\/+$/, '')}/auth/verify-email/confirm`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(expectedAccountId ? { 'X-ARu-Verification-Account': expectedAccountId } : {}),
      },
      body: JSON.stringify({ token }),
      signal: abort.signal,
    });
    if (!response.ok) throw new Error([400, 410, 422].includes(response.status) ? 'invalid' : 'retry');
    const payload = await response.json() as Result & { data?: Result };
    const result = payload.data ?? payload;
    if (result.verified !== true) throw new Error('retry');
    return result;
  } finally {
    clearTimeout(timeout);
  }
}
