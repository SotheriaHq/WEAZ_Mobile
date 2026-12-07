import type { NativeIslandNavItem } from '@/components/navigation/NativeIslandBottomNav';
import { MY_BAG_EMOJI } from '@/src/constants/bagging';
import type { AruIconLookupName } from '@/src/icons/aruIconRegistry';

export const NATIVE_ISLAND_KEYS = {
  designs: 'designs',
  market: 'market',
  bag: 'bag',
  charts: 'charts',
  inbox: 'inbox',
  profile: 'profile',
} as const;

export type NativeIslandKey = (typeof NATIVE_ISLAND_KEYS)[keyof typeof NATIVE_ISLAND_KEYS];

export const STUDIO_ISLAND_KEYS = {
  overview: 'overview',
  store: 'store',
  reviews: 'reviews',
  orders: 'orders',
  messages: 'messages',
  staff: 'staff',
  customers: 'customers',
  analytics: 'analytics',
  finance: 'finance',
} as const;

export type StudioIslandKey = (typeof STUDIO_ISLAND_KEYS)[keyof typeof STUDIO_ISLAND_KEYS];

export type AnyIslandKey = NativeIslandKey | StudioIslandKey | string;

export const NATIVE_ISLAND_ICONS: Record<NativeIslandKey | 'signIn', string> = {
  designs: String.fromCodePoint(0x1f457),
  market: String.fromCodePoint(0x1f3ea),
  bag: MY_BAG_EMOJI,
  charts: String.fromCodePoint(0x1f4d0),
  inbox: String.fromCodePoint(0x2709, 0xfe0f),
  profile: String.fromCodePoint(0x1f464),
  signIn: String.fromCodePoint(0x1f510),
};

const normalizePathname = (pathname: string) => pathname.replace(/^\/\(tabs\)/, '') || '/';

export const STUDIO_SURFACE_PARAM = 'surface';
export const STUDIO_SURFACE_PARAM_VALUE = 'studio';

export function isStudioIslandPath(pathname: string, surfaceParam?: string | null): boolean {
  if (surfaceParam === STUDIO_SURFACE_PARAM_VALUE) return true;
  const normalized = normalizePathname(pathname);
  return normalized === '/studio' || normalized.startsWith('/studio/');
}

export function isStudioIslandKey(key: string): key is StudioIslandKey {
  return Object.values(STUDIO_ISLAND_KEYS).includes(key as StudioIslandKey);
}

const STUDIO_ROUTE_KEY_TO_ISLAND: Record<string, StudioIslandKey> = {
  overview: STUDIO_ISLAND_KEYS.overview,
  store: STUDIO_ISLAND_KEYS.store,
  createProduct: STUDIO_ISLAND_KEYS.store,
  editProduct: STUDIO_ISLAND_KEYS.store,
  productDetail: STUDIO_ISLAND_KEYS.store,
  createCollection: STUDIO_ISLAND_KEYS.store,
  setup: STUDIO_ISLAND_KEYS.store,
  essentials: STUDIO_ISLAND_KEYS.store,
  reviews: STUDIO_ISLAND_KEYS.reviews,
  orders: STUDIO_ISLAND_KEYS.orders,
  customOrders: STUDIO_ISLAND_KEYS.orders,
  customOrderDetail: STUDIO_ISLAND_KEYS.orders,
  messages: STUDIO_ISLAND_KEYS.messages,
  staff: STUDIO_ISLAND_KEYS.staff,
  customers: STUDIO_ISLAND_KEYS.customers,
  analytics: STUDIO_ISLAND_KEYS.analytics,
  finance: STUDIO_ISLAND_KEYS.finance,
  verification: STUDIO_ISLAND_KEYS.overview,
  verificationApply: STUDIO_ISLAND_KEYS.overview,
  verificationSubmitted: STUDIO_ISLAND_KEYS.overview,
};

export function mapPathnameToStudioIslandKey(
  pathname: string,
  routeKey?: string | null,
): StudioIslandKey {
  const normalized = normalizePathname(pathname);

  if (
    normalized === '/inbox' ||
    normalized === '/messages' ||
    normalized.startsWith('/messages/')
  ) {
    return STUDIO_ISLAND_KEYS.messages;
  }

  if (normalized === '/studio/finance' || normalized.startsWith('/studio/finance/')) {
    return STUDIO_ISLAND_KEYS.finance;
  }
  if (normalized === '/studio/staff' || normalized.startsWith('/studio/staff/')) {
    return STUDIO_ISLAND_KEYS.staff;
  }

  const fromParam =
    typeof routeKey === 'string' && routeKey.trim().length > 0
      ? STUDIO_ROUTE_KEY_TO_ISLAND[routeKey.trim()]
      : undefined;
  if (fromParam) return fromParam;

  return STUDIO_ISLAND_KEYS.overview;
}

type StudioIslandTarget = {
  pathname: string;
  params?: Record<string, string>;
};

export function getStudioIslandTarget(key: string): StudioIslandTarget {
  if (key === STUDIO_ISLAND_KEYS.finance) {
    return { pathname: '/studio/finance' };
  }

  if (key === STUDIO_ISLAND_KEYS.messages) {
    return { pathname: '/(tabs)/inbox', params: { surface: STUDIO_SURFACE_PARAM_VALUE } };
  }

  if (key === STUDIO_ISLAND_KEYS.overview) {
    return { pathname: '/studio' };
  }
  return { pathname: '/studio', params: { routeKey: key } };
}

export function buildStudioIslandItems(args: {
  activeKey: string;
  messagesBadge?: number;
  storeSetupComplete?: boolean | null;
  isOnSetupRoute?: boolean;
}): NativeIslandNavItem[] {
  const items: Array<{
    key: StudioIslandKey;
    label: string;
    emoji: string;
    icon: AruIconLookupName;
    badge?: number;
    requiresSetup: boolean;
  }> = [
    { key: STUDIO_ISLAND_KEYS.overview, label: 'Dashboard', emoji: '📊', icon: 'dashboard', requiresSetup: true },
    { key: STUDIO_ISLAND_KEYS.store, label: 'Store', emoji: '🛍️', icon: 'market', requiresSetup: false },
    { key: STUDIO_ISLAND_KEYS.orders, label: 'Orders', emoji: '📦', icon: 'orders', requiresSetup: true },
    {
      key: STUDIO_ISLAND_KEYS.messages,
      label: 'Messages',
      emoji: '💬',
      icon: 'comments-chat',
      badge: args.messagesBadge,
      requiresSetup: true,
    },
    { key: STUDIO_ISLAND_KEYS.customers, label: 'Customers', emoji: '👤', icon: 'customers-staff', requiresSetup: true },
    { key: STUDIO_ISLAND_KEYS.analytics, label: 'Analytics', emoji: '📈', icon: 'analytics', requiresSetup: true },
    { key: STUDIO_ISLAND_KEYS.finance, label: 'Finance', emoji: '💰', icon: 'finance', requiresSetup: true },
  ];

  const setupLocked = args.storeSetupComplete === false || args.isOnSetupRoute === true;

  return items.map((item) => {
    const target = getStudioIslandTarget(item.key);
    return {
      key: item.key,
      label: item.label,
      emoji: item.emoji,
      icon: item.icon,
      active: args.activeKey === item.key,
      badge: item.badge,
      disabled: setupLocked && item.requiresSetup,
      navFlow: `studio→${item.key}`,
      targetRoute: target.pathname,
      targetParams: target.params,
    };
  });
}

const CATALOG_OWNER_SUBROUTES = new Set(['view', 'create-design', 'create-collection', 'edit-profile']);

function isVisitorCatalogPath(normalized: string): boolean {
  if (!normalized.startsWith('/catalog/')) return false;
  const segment = normalized.slice('/catalog/'.length).split('/')[0] ?? '';
  return segment.length > 0 && !CATALOG_OWNER_SUBROUTES.has(segment);
}

export function mapPathnameToIslandKey(pathname: string): NativeIslandKey | null {
  const normalized = normalizePathname(pathname);

  if (
    normalized === '/discover' ||
    normalized === '/search' ||
    normalized.startsWith('/products/') ||
    normalized === '/market-section' ||
    normalized === '/market-viewer' ||
    normalized === '/collection-viewer' ||
    normalized === '/collection-gallery'
  ) {
    return NATIVE_ISLAND_KEYS.market;
  }

  if (normalized === '/bag' || normalized === '/checkout' || normalized === '/payment') return NATIVE_ISLAND_KEYS.bag;

  if (normalized === '/charts') return NATIVE_ISLAND_KEYS.charts;

  if (normalized === '/inbox' || normalized.startsWith('/messages/')) return NATIVE_ISLAND_KEYS.inbox;

  if (normalized.startsWith('/profile/') || isVisitorCatalogPath(normalized)) return null;

  if (
    normalized === '/me' ||
    normalized === '/me-edit' ||
    normalized === '/catalog' ||
    normalized.startsWith('/catalog/') ||
    normalized === '/orders' ||
    normalized.startsWith('/orders/') ||
    normalized === '/notifications' ||
    normalized === '/reviews' ||
    normalized.startsWith('/reviews/') ||
    normalized === '/settings' ||
    normalized.startsWith('/settings/') ||
    normalized === '/studio' ||
    normalized.startsWith('/studio/')
  ) {
    return NATIVE_ISLAND_KEYS.profile;
  }

  return NATIVE_ISLAND_KEYS.designs;
}

export function buildNativeIslandItems(args: {
  activeKey: NativeIslandKey | null;
  isBrand: boolean;
  canShop: boolean;
  profileLabel: string;
  profileIcon: string;
  profileIconName?: AruIconLookupName;
  profileAvatarUri?: string | null;
  profileBadge?: number;
  inboxBadge?: number;
  bagBadge?: number;
}): NativeIslandNavItem[] {
  const baseItems: NativeIslandNavItem[] = [
    {
      key: NATIVE_ISLAND_KEYS.designs,
      label: 'Runway',
      emoji: NATIVE_ISLAND_ICONS.designs,
      icon: 'runway',
      active: args.activeKey === NATIVE_ISLAND_KEYS.designs,
    },
    {
      key: NATIVE_ISLAND_KEYS.market,
      label: 'Market',
      emoji: NATIVE_ISLAND_ICONS.market,
      icon: 'market',
      active: args.activeKey === NATIVE_ISLAND_KEYS.market,
    },
    {
      key: NATIVE_ISLAND_KEYS.bag,
      label: 'Bag',
      emoji: NATIVE_ISLAND_ICONS.bag,
      icon: 'bag',
      active: args.activeKey === NATIVE_ISLAND_KEYS.bag,
      badge: args.bagBadge,
    },
    {
      key: NATIVE_ISLAND_KEYS.charts,
      label: 'Charts',
      emoji: NATIVE_ISLAND_ICONS.charts,
      icon: 'charts',
      active: args.activeKey === NATIVE_ISLAND_KEYS.charts,
    },
    {
      key: NATIVE_ISLAND_KEYS.inbox,
      label: 'Inbox',
      emoji: NATIVE_ISLAND_ICONS.inbox,
      icon: 'inbox',
      active: args.activeKey === NATIVE_ISLAND_KEYS.inbox,
      badge: args.inboxBadge,
    },
    {
      key: NATIVE_ISLAND_KEYS.profile,
      label: args.profileLabel,
      emoji: args.profileIcon,
      icon: args.profileIconName,
      avatarUri: args.profileAvatarUri ?? null,
      active: args.activeKey === NATIVE_ISLAND_KEYS.profile,
    },
  ];

  return baseItems.filter((item) => {
    if (item.key === NATIVE_ISLAND_KEYS.bag) return args.canShop && !args.isBrand;
    if (item.key === NATIVE_ISLAND_KEYS.charts) return !args.isBrand;
    return true;
  });
}

export function getNativeIslandRoute(key: string, isBrand: boolean) {
  if (key === NATIVE_ISLAND_KEYS.designs) return '/' as const;
  if (key === NATIVE_ISLAND_KEYS.market) return '/(tabs)/discover' as const;
  if (key === NATIVE_ISLAND_KEYS.inbox) return '/(tabs)/inbox' as const;
  if (key === NATIVE_ISLAND_KEYS.charts) return '/(tabs)/charts' as const;
  if (key === NATIVE_ISLAND_KEYS.profile) return isBrand ? '/catalog' : '/(tabs)/me';
  return null;
}
