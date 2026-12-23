type BadgeProfile = {
  verificationBadgeVisible?: boolean | null;
  verified?: boolean | null;
  verificationStatus?: string | null;
  storeStatus?: string | null;
  isStoreOpen?: boolean | null;
};

export function resolveCatalogVerificationBadges(profile?: BadgeProfile | null) {
  const canonical = profile?.verificationBadgeVisible;
  if (typeof canonical === 'boolean') {
    return { brandVerified: canonical, storeVerified: false };
  }

  const status = profile?.storeStatus?.toUpperCase() ?? '';
  const open = (status === 'OPEN' || (!status && profile?.isStoreOpen === true)) &&
    profile?.isStoreOpen !== false;
  const verification = profile?.verificationStatus?.toUpperCase() ?? '';
  const eligible = open && (!verification || verification === 'APPROVED');
  return {
    brandVerified: eligible && profile?.verified === true,
    storeVerified: eligible && verification === 'APPROVED',
  };
}

export function catalogNameVerificationBadge<T extends { variant: string }>(badges: readonly T[]): T | undefined {
  return badges.find(badge => badge.variant === 'brand_verified') ?? badges.find(badge => badge.variant === 'store_verified');
}

export function catalogSecondaryBadges<T extends { variant: string }>(badges: readonly T[]): T[] {
  return badges.filter(badge => badge.variant !== 'brand_verified' && !badge.variant.startsWith('store_'));
}
