export function adminEmailContinuationUrl(hint: unknown, configuredWebUrl: string): string | null {
  if (hint !== '/admin') return null;
  try {
    const base = new URL(configuredWebUrl);
    if (base.protocol !== 'https:' || base.username || base.password || base.origin === 'null') return null;
    return new URL('/admin', base.origin).href;
  } catch {
    return null;
  }
}
