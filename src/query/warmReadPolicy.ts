export function isSessionReadDenied(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const failed = error as { status?: number; response?: { status?: number } };
  const status = failed.response?.status ?? failed.status;
  return status === 401 || status === 403;
}

export function warmReadDisposition({ hasData, pending, error }: {
  hasData: boolean;
  pending: boolean;
  error: unknown;
}): 'content' | 'loading' | 'error' {
  if (isSessionReadDenied(error)) return 'error';
  if (hasData) return 'content';
  if (error) return 'error';
  return pending ? 'loading' : 'error'; // no successful value is not an empty result
}
