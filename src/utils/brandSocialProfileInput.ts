import type { BrandLinkPlatform } from './socialLinks';

type StrictPlatform = Exclude<BrandLinkPlatform, 'facebook'>;
const HOSTS = {
  instagram: ['instagram.com', 'www.instagram.com'],
  twitter: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'],
  tiktok: ['tiktok.com', 'www.tiktok.com'],
} as const;
const RESERVED = {
  instagram: new Set(['p','reel','reels','stories','explore','accounts','direct','about','share','developer','legal','privacy','terms','help','api','graphql','challenge']),
  twitter: new Set(['home','explore','search','notifications','messages','settings','compose','i','intent','share','hashtag','login','signup','account','about','privacy','tos','help']),
};
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const PRIVATE_SUFFIX = /(?:^|\.)(?:localhost|local|internal|home|lan|intranet|test|invalid|example|onion|arpa)$/i;
// eslint-disable-next-line no-control-regex
const UNUSABLE = /[\s\x00-\x1f\x7f<>"'\x60\\]/;

function validHandle(platform: Exclude<StrictPlatform,'website'>, handle: string): boolean {
  if (platform === 'twitter')
    return /^[a-z0-9_]{1,15}$/i.test(handle) && !RESERVED.twitter.has(handle.toLowerCase());
  if (platform === 'instagram')
    return /^[a-z0-9._]{1,30}$/i.test(handle) && !handle.startsWith('.') && !handle.endsWith('.') && !handle.includes('..') && !RESERVED.instagram.has(handle.toLowerCase());
  return /^[a-z0-9._]{2,24}$/i.test(handle) && !handle.endsWith('.') && !handle.includes('..');
}

/** Deterministic format only. Never contacts a platform, verifies ownership,
 * checks existence, or resolves an avatar. Legacy read parser is unchanged. */
export function parseBrandSocialProfileInput(platform: StrictPlatform, input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const value = input.trim();
  if (!value || value.length > 2048 || UNUSABLE.test(value)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value);
  if (hasScheme && !/^https:\/\//i.test(value)) return null;
  if (platform !== 'website' && !hasScheme && !value.includes('/') && !value.includes('?') && !value.includes('#')) {
    const handle = value.replace(/^@/, '');
    if (validHandle(platform, handle) && ![...Object.values(HOSTS).flat(), 'facebook.com','www.facebook.com','m.facebook.com'].includes(value.toLowerCase()))
      return 'https://' + HOSTS[platform][0] + '/' + (platform === 'tiktok' ? '@' : '') + handle;
  }
  const absolute = hasScheme ? value : 'https://' + value;
  // Validate the original authority/path before URL normalization can remove
  // dot segments, ports, percent escapes, or an empty user-info marker.
  const match = absolute.match(/^https:\/\/([^/?#]+)([^?#]*)(?:\?[^#]*)?(?:#.*)?$/i);
  if (!match || !DOMAIN.test(match[1])) return null;
  try {
    const url = new URL(absolute);
    if (url.username || url.password || url.port || url.protocol !== 'https:' || !DOMAIN.test(url.hostname)) return null;
    if (platform === 'website') {
      if (PRIVATE_SUFFIX.test(url.hostname) || /(?:^|\.)xn--/i.test(url.hostname)) return null;
      // No resolution, redirect following, or network lookup. This says
      // nothing about the eventual host's ownership or public reachability.
      return url.pathname === '/' && !url.search && !url.hash ? url.origin : url.href;
    }
    if (!(HOSTS[platform] as readonly string[]).includes(url.hostname)) return null;
    const pattern = platform === 'tiktok' ? /^\/@([a-z0-9._]+)\/?$/i : /^\/([a-z0-9._]+)\/?$/i;
    const handle = match[2].match(pattern)?.[1];
    if (!handle || !validHandle(platform, handle)) return null;
    return 'https://' + HOSTS[platform][0] + '/' + (platform === 'tiktok' ? '@' : '') + handle;
  } catch { return null; }
}


// Mutation-only validation. Keep historical read/link parser as before.
export const profileSocialFields = { socialInstagram:'instagram', socialTwitter:'twitter', socialWebsite:'website' } as const;
export type ProfileSocialField = keyof typeof profileSocialFields;
type SocialDraft = Record<ProfileSocialField,string>;
export function socialProfileFieldError(field: ProfileSocialField, draft: SocialDraft, baseline: SocialDraft | null): string | undefined {
  if (!baseline || draft[field].trim() === baseline[field].trim() || !draft[field].trim()) return undefined;
  return parseBrandSocialProfileInput(profileSocialFields[field],draft[field]) ? undefined :
    field === 'socialWebsite' ? 'Enter a valid HTTPS website address.' : 'Enter a valid profile handle or profile link.';
}
export function socialProfilePatch(draft: SocialDraft, baseline: SocialDraft) {
  const patch: Partial<Record<ProfileSocialField,string|null>> = {};
  for (const field of Object.keys(profileSocialFields) as ProfileSocialField[]) {
    if (draft[field].trim() === baseline[field].trim()) continue;
    if (!draft[field].trim()) { patch[field]=null; continue; }
    const canonical = parseBrandSocialProfileInput(profileSocialFields[field],draft[field]);
    if (!canonical) throw Error(socialProfileFieldError(field,draft,baseline));
    if (canonical !== baseline[field]) patch[field]=canonical;
  }
  return patch;
}
