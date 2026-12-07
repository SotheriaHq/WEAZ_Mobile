import type { AuthUser, BrandMemberRole } from '@/src/auth/AuthContext';

const ACTIVE_STATUS = 'ACTIVE';

const CATALOG_WRITE_ROLES = new Set<BrandMemberRole>([
  'OWNER',
  'MANAGER',
  'CATALOG_MANAGER',
]);
const ORDERS_READ_ROLES = new Set<BrandMemberRole>([
  'OWNER',
  'MANAGER',
  'ORDER_MANAGER',
  'SUPPORT_AGENT',
  'VIEWER',
]);
const ORDERS_UPDATE_ROLES = new Set<BrandMemberRole>([
  'OWNER',
  'MANAGER',
  'ORDER_MANAGER',
]);
const MESSAGES_READ_ROLES = new Set<BrandMemberRole>([
  'OWNER',
  'MANAGER',
  'SUPPORT_AGENT',
]);
const MESSAGES_REPLY_ROLES = new Set<BrandMemberRole>([
  'OWNER',
  'MANAGER',
  'SUPPORT_AGENT',
]);
const PAYOUTS_READ_ROLES = new Set<BrandMemberRole>(['OWNER']);

const getActiveMemberships = (user?: Pick<AuthUser, 'brandMemberships'> | null) =>
  (Array.isArray(user?.brandMemberships) ? user.brandMemberships : []).filter(
    (membership) => membership.status === ACTIVE_STATUS,
  );

export function getActiveBrandMembership(user?: AuthUser | null) {
  const activeMemberships = getActiveMemberships(user);
  if (activeMemberships.length === 0) {
    if (user?.type === 'BRAND' && user.activeBrandId) {
      return {
        brandId: user.activeBrandId,
        brandName: user.brandFullName ?? '',
        role: 'OWNER' as const,
        status: 'ACTIVE' as const,
        isOwner: true,
      };
    }
    return null;
  }

  return (
    activeMemberships.find((membership) => membership.brandId === user?.activeBrandId) ??
    activeMemberships[0] ??
    null
  );
}

export function getActiveBrandId(user?: AuthUser | null): string | null {
  return getActiveBrandMembership(user)?.brandId ?? user?.activeBrandId ?? null;
}

export function getSelfIdentityIds(user?: AuthUser | null): string[] {
  if (!user) return [];
  const ids = [
    user.id,
    user.activeBrandId,
    ...getActiveMemberships(user).map((membership) => membership.brandId),
  ];
  return Array.from(
    new Set(
      ids
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id): id is string => id.length > 0),
    ),
  );
}

export function isSelfIdentity(user: AuthUser | null | undefined, candidateId?: string | null): boolean {
  const candidate = typeof candidateId === 'string' ? candidateId.trim() : '';
  if (!candidate) return false;
  return getSelfIdentityIds(user).includes(candidate);
}

export function isOwnCatalogueTarget(
  user: AuthUser | null | undefined,
  candidateId?: string | null,
  username?: string | null,
): boolean {
  if (isSelfIdentity(user, candidateId)) return true;
  const theirs = typeof username === 'string' ? username.trim().toLowerCase() : '';
  const mine = typeof user?.username === 'string' ? user.username.trim().toLowerCase() : '';
  return theirs.length > 0 && theirs === mine;
}

export function hasActiveBrandMembership(user?: AuthUser | null): boolean {
  return Boolean(getActiveBrandMembership(user));
}

export function isBrandAccount(user?: AuthUser | null): boolean {
  if (!user) return false;
  return user.type === 'BRAND' || hasActiveBrandMembership(user);
}

export function isUnprovisionedBrandPrincipal(user?: AuthUser | null): boolean {
  if (user?.type !== 'BRAND') return false;
  return getActiveMemberships(user).length === 0;
}

export function isBrandOwner(user?: AuthUser | null, brandId?: string | null): boolean {
  const membership = brandId
    ? getActiveMemberships(user).find((entry) => entry.brandId === brandId)
    : getActiveBrandMembership(user);
  return Boolean(membership?.isOwner || membership?.role === 'OWNER');
}

export function hasBrandRole(
  user: AuthUser | null | undefined,
  roles: Iterable<BrandMemberRole>,
  brandId?: string | null,
): boolean {
  const roleSet = new Set(roles);
  const membership = brandId
    ? getActiveMemberships(user).find((entry) => entry.brandId === brandId)
    : getActiveBrandMembership(user);
  return Boolean(membership && roleSet.has(membership.role));
}

export const canManageCatalog = (user?: AuthUser | null, brandId?: string | null) =>
  hasBrandRole(user, CATALOG_WRITE_ROLES, brandId);

export const canReadOrders = (user?: AuthUser | null, brandId?: string | null) =>
  hasBrandRole(user, ORDERS_READ_ROLES, brandId);

export const canUpdateOrders = (user?: AuthUser | null, brandId?: string | null) =>
  hasBrandRole(user, ORDERS_UPDATE_ROLES, brandId);

export const canReadMessages = (user?: AuthUser | null, brandId?: string | null) =>
  hasBrandRole(user, MESSAGES_READ_ROLES, brandId);

export const canReplyMessages = (user?: AuthUser | null, brandId?: string | null) =>
  hasBrandRole(user, MESSAGES_REPLY_ROLES, brandId);

export const canReadPayouts = (user?: AuthUser | null, brandId?: string | null) =>
  hasBrandRole(user, PAYOUTS_READ_ROLES, brandId);
