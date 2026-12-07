
const URL_REGEX = /^https?:\/\//i;
const SOCIAL_HANDLE_REGEX = /^@?[A-Za-z0-9._-]{2,50}$/;

export type SocialPlatform = 'instagram' | 'facebook' | 'twitter' | 'website';

const PLATFORM_BASE: Record<SocialPlatform, string> = {
  instagram: 'https://instagram.com',
  facebook: 'https://facebook.com',
  twitter: 'https://x.com',
  website: '',
};

export function ensureHttps(value?: string | null): string | undefined {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return undefined;
  if (URL_REGEX.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^https?:\/\//i, '')}`;
}

export function isSupportedSocialValue(value?: string | null): boolean {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return true;
  return URL_REGEX.test(trimmed) || SOCIAL_HANDLE_REGEX.test(trimmed) || trimmed.includes('.');
}

export function normalizeSocialLink(
  platform: SocialPlatform,
  value?: string | null,
): string | undefined {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return undefined;

  if (URL_REGEX.test(trimmed)) return trimmed;

  const handle = SOCIAL_HANDLE_REGEX.test(trimmed) ? trimmed.replace(/^@/, '') : trimmed;
  if (!handle) return undefined;

  const base = PLATFORM_BASE[platform];
  return base ? `${base}/${handle}` : ensureHttps(trimmed);
}
