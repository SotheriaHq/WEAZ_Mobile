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

/** Studio dock keys — mirror `fthreadly` StudioSidebar / IslandBottomNav. */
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
  // The triangular rule — the same mark as the Size Guide entry in Settings
  // and the size chip on the profile, so the three read as one feature.
  charts: String.fromCodePoint(0x1f4d0),
  inbox: String.fromCodePoint(0x2709, 0xfe0f),
  profile: String.fromCodePoint(0x1f464),
  signIn: String.fromCodePoint(0x1f510),
};

const normalizePathname = (pathname: string) => pathname.replace(/^\/\(tabs\)/, '') || '/';
/** Both Expo Studio route aliases render the same WebView. A native glass
 * RenderNode cannot capture that separate surface and must never target it. */
export function isStudioWebViewPath(pathname: string): boolean {
  const normalized = normalizePathname(pathname).replace(/\/+$/, '');
  return normalized === '/studio' || normalized === '/studio/webview';
}


/**
 * Marks a native screen as being entered from — and still part of — the Studio.
 *
 * Most Studio destinations live under `/studio/...`, so the pathname is enough.
 * Messaging does not: the native inbox is the Studio's messages screen AND the
 * shopper's inbox, and the two need different docks. The pathname cannot tell
 * them apart, so the navigation that got you there says which one it is.
 */
export const STUDIO_SURFACE_PARAM = 'surface';
export const STUDIO_SURFACE_PARAM_VALUE = 'studio';

/** True while the brand is inside the Studio surface (should show studio dock). */
export function isStudioIslandPath(pathname: string, surfaceParam?: string | null): boolean {
  const normalized = normalizePathname(pathname);
  // Only shared messaging routes can carry the Studio surface parameter.
  // A retained parameter from Inbox must not turn Market/Runway/Me into Studio.
  if (surfaceParam === STUDIO_SURFACE_PARAM_VALUE &&
      (normalized === '/inbox' || normalized === '/messages' || normalized.startsWith('/messages/'))) {
    return true;
  }
  return normalized === '/studio' || normalized.startsWith('/studio/');
}

export function isStudioIslandKey(key: string): key is StudioIslandKey {
  return Object.values(STUDIO_ISLAND_KEYS).includes(key as StudioIslandKey);
}

/**
 * Studio WebView sub-routes (create product, verification, …) map onto the
 * nearest primary dock tab so the active chip still makes sense.
 */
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

  // Reached through the Studio dock's Messages chip (see `isStudioIslandPath`).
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

/**
 * Native targets for each Studio dock chip. Finance and Staff are native
 * screens; everything else reuses the Studio WebView with a `routeKey`.
 */
export function getStudioIslandTarget(key: string): StudioIslandTarget {
  // Finance stays native (wallet UI). Everything else — including Staff — stays
  // inside the Studio WebView so island hops do not unmount/re-handoff the shell.
  if (key === STUDIO_ISLAND_KEYS.finance) {
    return { pathname: '/studio/finance' };
  }

  /**
   * Messages is native, so go there directly instead of via the web route.
   *
   * This chip used to load `/studio/messages` in the WebView — a URL the
   * navigation bridge is guaranteed to reject, because `classifyMessagePath`
   * runs before the allowed-Studio-routes check and hands every messaging path
   * to the native inbox. So the tap painted the web messages screen, then threw
   * it away and pushed the native one: the flicker, and a wasted page load
   * every time.
   *
   * `surface: 'studio'` is what tells the island this is still Studio. Without
   * it the dock reads the pathname, sees `/inbox`, and swaps the Studio dock for
   * the shopper one — so a brand who tapped a Studio chip ends up looking at the
   * buyer island with no way back to the rest of Studio.
   */
  if (key === STUDIO_ISLAND_KEYS.messages) {
    return { pathname: '/(tabs)/inbox', params: { surface: STUDIO_SURFACE_PARAM_VALUE } };
  }

  if (key === STUDIO_ISLAND_KEYS.overview) {
    return { pathname: '/studio' };
  }
  return { pathname: '/studio', params: { routeKey: key } };
}

/**
 * Same primary set as web `StudioSidebar` / mobile web IslandBottomNav —
 * INCLUDING its setup gating, which this had been missing entirely.
 *
 * Rule 1 of the Studio is that its links are inactive until store setup is
 * complete. Web enforced that; this dock did not carry `requiresSetup` at all,
 * so every chip rendered live. It went unnoticed because the two look
 * interchangeable, but they are not interchangeable in the one place that
 * matters: inside the native app `StudioScaffold` skips `StudioSidebar`
 * (`!isEmbeddedMobile`), so the web gate is not merely bypassed — the entire
 * component that owns it is never rendered. This dock IS the Studio nav on
 * native, and it is the only thing that can gate it.
 *
 * `Store` is the one always-open destination: it is where setup lives, so
 * locking it would lock the brand out of finishing.
 */
export function buildStudioIslandItems(args: {
  activeKey: string;
  messagesBadge?: number;
  /**
   * Tri-state, matching `useStoreSetupStatus`: false = incomplete, true =
   * complete, null/undefined = not known yet. Only an explicit `false` locks.
   * A slow or failed status check must never strand a brand whose store is
   * live — the same stance the web guard takes.
   */
  storeSetupComplete?: boolean | null;
  /**
   * True while the brand is on a setup screen. Proof that setup is unfinished
   * that costs no network, which matters because `storeSetupComplete` is null
   * for as long as the status request is in flight — exactly the window the
   * brand spends walking through setup.
   */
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
    /*
      Reviews and Staff are desktop-sidebar sections, not dock chips.

      Same reasoning as the web dock in `StudioSidebar.tsx`: this strip is
      phone-width and every chip added takes width from Store, Orders and
      Messages — the three a brand actually works out of. Both remain in
      STUDIO_ISLAND_KEYS and keep their `mapStudioPathnameToIslandKey` entries
      so an existing deep link still resolves through
      `mapPathnameToStudioIslandKey` to a known key instead of
      falling through to a wrong chip.
    */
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

/**
 * Catalogue sub-routes that belong to the OWNER, not to a visited brand.
 *
 * `/catalog/<anything-else>` is a brand id, i.e. somebody else's catalogue.
 * Keep in step with `FOCUSED_CATALOG_FLOW` in `app/(tabs)/_layout.tsx`.
 */
const CATALOG_OWNER_SUBROUTES = new Set(['view', 'create-design', 'create-collection', 'edit-profile']);

function isVisitorCatalogPath(normalized: string): boolean {
  if (!normalized.startsWith('/catalog/')) return false;
  const segment = normalized.slice('/catalog/'.length).split('/')[0] ?? '';
  return segment.length > 0 && !CATALOG_OWNER_SUBROUTES.has(segment);
}

/** The chip to light for a pathname, or `null` when none of them is true. */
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

  /*
    Somebody else's catalogue or profile is NOT the Me surface.

    These two used to map to the profile chip along with the owner's own
    screens, so standing on another brand's catalogue — or any stranger's
    public profile — lit the user's own avatar in the island. Combined with a
    tab jump that did not pop the nested stack, that is how a brand came to
    believe they were looking at their own account in visitor mode: the island
    said "me" and the screen showed someone else.

    They return no key at all. Both are push-reached drill-downs with a Back
    affordance of their own, and no island chip is a true statement about where
    you are. The owner's own catalogue sub-flows (`create-design`,
    `edit-profile`, ...) are NOT affected — they stay on the profile chip, and
    the tab shell hides the island for them anyway.
  */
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
    // Studio uses its own dock while open; outside Studio the entry still
    // lives under the brand Profile / Me surface.
    normalized === '/studio' ||
    normalized.startsWith('/studio/')
  ) {
    return NATIVE_ISLAND_KEYS.profile;
  }

  return NATIVE_ISLAND_KEYS.designs;
}

export function buildNativeIslandItems(args: {
  /** `null` when the current route is nobody's tab — then no chip is active. */
  activeKey: NativeIslandKey | null;
  isBrand: boolean;
  /** A signed-in shopper (cached or live). Bag exists only for them. */
  canShop: boolean;
  profileLabel: string;
  profileIcon: string;
  /** Canonical ARU icon key for the profile chip (`'me'` when signed in). */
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

  // Brands do not shop. Bag is a buyer surface, and leaving it on the brand
  // island gave sellers a route into their own checkout — and from there into
  // the buyer orders screen, which is not their orders at all.
  //
  // Charts goes with it, for the same reason: it reads a SHOPPER's fittings
  // against size grades, and a brand has no fittings to read.
  //
  // A guest has no bag either: there is nothing to put in it until they sign
  // in, and bagging from a product already asks them to.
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
