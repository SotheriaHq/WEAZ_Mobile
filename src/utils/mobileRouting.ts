import type { Href } from 'expo-router';

import type { MobileNotification } from '@/src/api/NotificationsApi';
import type { SearchItem } from '@/src/types/search';
import type { MessageContextParams } from '@/src/types/messaging';

type RouterTarget = Href;
type MessageNotificationTarget = {
  type: 'thread' | 'inbox' | 'unsupported';
  params: MessageContextParams;
};

function parseHrefId(href: string, pattern: RegExp): string | null {
  const match = href.match(pattern);
  return match?.[1] ?? null;
}

function parseTargetUrlPath(targetUrl: string) {
  try {
    return new URL(targetUrl, 'https://wiez.mobile').pathname;
  } catch {
    return targetUrl.split('?')[0] || targetUrl;
  }
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function firstQueryValue(params: URLSearchParams, keys: string[]): string | null {
  for (const key of keys) {
    const value = readString(params.get(key));
    if (value) return value;
  }
  return null;
}

function parseTargetUrl(targetUrl: string): { path: string; params: URLSearchParams } | null {
  try {
    const parsed = new URL(targetUrl, 'https://wiez.mobile');
    const schemeHostPath =
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'https:' &&
      parsed.hostname &&
      !parsed.pathname;
    const rawPath = schemeHostPath ? `/${parsed.hostname}` : parsed.pathname || '/';
    return {
      path: rawPath.startsWith('/') ? rawPath : `/${rawPath}`,
      params: parsed.searchParams,
    };
  } catch {
    return null;
  }
}

function isMessageLikeValue(value: unknown): boolean {
  return typeof value === 'string' && value.toLowerCase().includes('message');
}

function isMessageTargetUrl(targetUrl: unknown): boolean {
  const normalizedTargetUrl = readString(targetUrl);
  if (!normalizedTargetUrl) return false;

  const parsed = parseTargetUrl(normalizedTargetUrl);
  if (!parsed) return false;

  const path = parsed.path.toLowerCase();
  const tab = readString(parsed.params.get('tab'))?.toLowerCase();
  const openChat = readString(parsed.params.get('openChat'))?.toLowerCase();

  return (
    path === '/messages' ||
    path.startsWith('/messages/') ||
    path === '/inbox' ||
    path === '/studio/messages' ||
    path.startsWith('/studio/messages/') ||
    tab === 'messages' ||
    openChat === '1' ||
    openChat === 'true'
  );
}

function isMessageNotificationPayload(payload: Record<string, unknown> | null | undefined): boolean {
  if (!payload) return false;
  return (
    isMessageLikeValue(payload.type) ||
    isMessageLikeValue(payload.category) ||
    isMessageLikeValue(payload.notificationType) ||
    isMessageTargetUrl(payload.targetUrl)
  );
}

export function parseMessageTargetUrl(targetUrl: unknown): MessageContextParams {
  const normalizedTargetUrl = readString(targetUrl);
  if (!normalizedTargetUrl || !isMessageTargetUrl(normalizedTargetUrl)) {
    return {};
  }

  const parsed = parseTargetUrl(normalizedTargetUrl);
  if (!parsed) return {};

  const threadId = firstQueryValue(parsed.params, ['threadId', 'thread']);
  const conversationId = firstQueryValue(parsed.params, ['conversationId']) ?? threadId;

  return {
    threadId,
    conversationId,
    messageId: firstQueryValue(parsed.params, ['messageId']),
    orderId: firstQueryValue(parsed.params, ['orderId']),
    customOrderId: firstQueryValue(parsed.params, ['customOrderId']),
    brandId: firstQueryValue(parsed.params, ['brandId']),
    customerId: firstQueryValue(parsed.params, ['customerId']),
    targetUrl: normalizedTargetUrl,
  };
}

function mergeMessageContexts(
  primary: MessageContextParams,
  fallback: MessageContextParams,
): MessageContextParams {
  return {
    threadId: primary.threadId ?? fallback.threadId ?? null,
    conversationId: primary.conversationId ?? fallback.conversationId ?? primary.threadId ?? fallback.threadId ?? null,
    messageId: primary.messageId ?? fallback.messageId ?? null,
    orderId: primary.orderId ?? fallback.orderId ?? null,
    customOrderId: primary.customOrderId ?? fallback.customOrderId ?? null,
    brandId: primary.brandId ?? fallback.brandId ?? null,
    customerId: primary.customerId ?? fallback.customerId ?? null,
    actorUserId: primary.actorUserId ?? fallback.actorUserId ?? null,
    targetUrl: primary.targetUrl ?? fallback.targetUrl ?? null,
    designId: primary.designId ?? fallback.designId ?? null,
    productId: primary.productId ?? fallback.productId ?? null,
  };
}

function hasSupportedMessageContext(context: MessageContextParams): boolean {
  return Boolean(
    context.threadId ||
      context.conversationId ||
      context.messageId ||
      context.orderId ||
      context.customOrderId ||
      context.brandId ||
      context.customerId,
  );
}

export function buildMessageNotificationRoute(target: MessageNotificationTarget): RouterTarget {
  if (target.type !== 'thread') {
    return '/(tabs)/inbox' as Href;
  }

  const routeThreadId =
    target.params.threadId ??
    target.params.conversationId ??
    'resolve';

  return {
    pathname: '/messages/[threadId]',
    params: {
      threadId: routeThreadId,
      ...(target.params.conversationId ? { conversationId: target.params.conversationId } : null),
      ...(target.params.messageId ? { messageId: target.params.messageId } : null),
      ...(target.params.orderId ? { orderId: target.params.orderId } : null),
      ...(target.params.customOrderId ? { customOrderId: target.params.customOrderId } : null),
      ...(target.params.brandId ? { brandId: target.params.brandId } : null),
      ...(target.params.customerId ? { customerId: target.params.customerId } : null),
    },
  } as Href;
}

export function routeForSearchItem(item: SearchItem): RouterTarget {
  const metadata = (item.metadata ?? {}) as Record<string, unknown>;
  const ownerId = typeof metadata.ownerId === 'string' ? metadata.ownerId : null;
  const profileUserId = typeof metadata.profileUserId === 'string' ? metadata.profileUserId : null;
  const brandId = typeof metadata.brandId === 'string' ? metadata.brandId : null;
  const brandOwnerId = typeof metadata.brandOwnerId === 'string' ? metadata.brandOwnerId : null;

  switch (item.type) {
    case 'profile': {
      const routeProfileId =
        profileUserId ?? ownerId ?? parseHrefId(item.href, /\/profile\/([^/?#]+)/) ?? item.id;
      // Backend search `dedupeIdentity` collapses a brand result into its richer
      // owner profile row, so brand identities (e.g. Avery) arrive here as a
      // `profile` item carrying brand metadata. Route those to the brand
      // catalogue/store visitor screen, not the generic public/patched-brands
      // profile. `/brands/:id` resolves by owner user id, which is `profileUserId`
      // (== ownerId == item.id for profiles), matching how `brand` items route.
      const brandName = typeof metadata.brandName === 'string' ? metadata.brandName.trim() : '';
      const isBrandProfile = Boolean(brandId) || brandName.length > 0;
      if (isBrandProfile && routeProfileId) {
        return { pathname: '/catalog/[brandId]', params: { brandId: routeProfileId } } as Href;
      }
      if (routeProfileId) {
        return { pathname: '/profile/[id]', params: { id: routeProfileId } } as Href;
      }
      break;
    }
    case 'brand': {
      const routeBrandId = ownerId ?? item.id ?? parseHrefId(item.href, /\/profile\/([^/?#]+)/);
      if (routeBrandId) {
        return { pathname: '/catalog/[brandId]', params: { brandId: routeBrandId } } as Href;
      }
      break;
    }
    case 'product': {
      const routeBrandId = brandId ?? brandOwnerId;
      if (routeBrandId) {
        return {
          pathname: '/catalog/[brandId]',
          params: { brandId: routeBrandId, tab: 'Shop', productId: item.id },
        } as Href;
      }
      return { pathname: '/products/[productId]', params: { productId: item.id } } as Href;
    }
    case 'collection':
      return routeForStoreCollectionTarget(item.id);
    case 'design':
      return routeForDesignTarget(item.id);
    case 'tag':
      return {
        pathname: '/search',
        params: { q: item.title, type: 'tag', autoSubmit: '1' },
      } as Href;
    default:
      break;
  }

  return '/search' as Href;
}

export function routeForDesignTarget(
  designId: string,
  options: {
    openComments?: boolean;
    commentId?: string | null;
    /**
     * The cover already decoded on the calling screen. Handing it over lets the
     * viewer paint on its FIRST frame instead of holding a loader for the
     * detail request — measured at ~1.7s between screen_mounted and data_ready.
     */
    coverImage?: string | null;
    coverFileId?: string | null;
  } = {},
): RouterTarget {
  /*
    THE content viewer is `/market-viewer`. There is no second one.

    This used to return `/designs/[designId]`, which rendered
    `CollectionDetailViewer` — a completely different screen: a left-hand action
    rail, its own back pill, its own share sheet, no metadata sheet. Which of
    the two designs a shopper saw depended entirely on how they arrived. Tapping
    a design in a brand's catalogue gave the modern viewer; opening the SAME
    design from a comment notification, a search result, saved items, or a
    Studio link gave the old one. Same content, same account, two apps.

    Nothing about that was a decision — the catalogue was migrated to
    `/market-viewer` and these builders were not, so the old screen survived on
    the routes nobody re-tested. `legacyCollectionId` went with it: the viewer
    resolves designs by id directly and never needed the collection alias.
  */
  return {
    pathname: '/market-viewer',
    params: {
      sourceType: 'DESIGN',
      sourceId: designId,
      ...(options.openComments ? { openComments: '1' } : null),
      ...(options.commentId ? { commentId: options.commentId } : null),
      ...(options.coverImage ? { coverImage: options.coverImage } : null),
      ...(options.coverFileId ? { coverFileId: options.coverFileId } : null),
    },
  } as unknown as Href;
}

export function routeForStoreCollectionTarget(
  collectionId: string,
  options: {
    openComments?: boolean;
    commentId?: string | null;
  } = {},
): RouterTarget {
  // Store collections have their own viewer (`/collection-viewer`); same
  // consolidation as `routeForDesignTarget` above.
  return {
    pathname: '/collection-viewer',
    params: {
      collectionId,
      ...(options.openComments ? { openComments: '1' } : null),
      ...(options.commentId ? { commentId: options.commentId } : null),
    },
  } as unknown as Href;
}

function routeForLegacyCollectionBackedDesignTarget(
  legacyCollectionId: string,
  openComments?: boolean,
  commentId?: string | null,
): RouterTarget {
  return routeForDesignTarget(legacyCollectionId, {
    openComments,
    commentId,
  });
}

function routeForProductTarget(notification: MobileNotification): RouterTarget {
  const payload = (notification.payload ?? {}) as Record<string, unknown>;
  const brandId =
    (typeof payload.brandId === 'string' ? payload.brandId : null) ??
    (typeof payload.brandOwnerId === 'string' ? payload.brandOwnerId : null);

  if (brandId) {
    return {
      pathname: '/catalog/[brandId]',
      params: {
        brandId,
        tab: 'Shop',
        productId: notification.target?.id ?? (typeof payload.productId === 'string' ? payload.productId : ''),
      },
    } as Href;
  }

  const productId =
    notification.target?.id ??
    (typeof payload.productId === 'string' ? payload.productId : null);

  if (productId) {
    return { pathname: '/products/[productId]', params: { productId } } as Href;
  }

  return '/(tabs)/discover' as Href;
}

/**
 * Who is reading the notification. Account-lifecycle notifications point at
 * "your profile", and which screen that is depends on the account type — a brand
 * owner's home is their catalogue, not the shopper profile.
 */
export type NotificationViewer = {
  role?: string | null;
  type?: 'BRAND' | 'REGULAR' | string | null;
  activeBrandId?: string | null;
} | null;

const viewerIsBrand = (viewer: NotificationViewer): boolean =>
  Boolean(viewer && (viewer.type === 'BRAND' || viewer.activeBrandId));

/** The viewer's own profile home, by account type. */
const routeForOwnProfile = (viewer: NotificationViewer): RouterTarget =>
  (viewerIsBrand(viewer) ? '/catalog' : '/(tabs)/me') as Href;

/** Review events the brand still has to act on (or wait on): open the editor. */
const CONTENT_REVIEW_EDIT_TYPES = new Set([
  'CONTENT_SUBMITTED_FOR_REVIEW',
  'CONTENT_RESUBMITTED',
  'CONTENT_CHANGES_REQUESTED',
  'CONTENT_REVIEW_REJECTED',
  'CONTENT_REVIEW_FAILED',
  'CONTENT_PUBLISH_FAILED',
]);
/** Review events that end with the piece live: open it where the brand manages it. */
const CONTENT_REVIEW_LIVE_TYPES = new Set(['CONTENT_REVIEW_APPROVED', 'CONTENT_PUBLISHED']);

export function routeForNotification(
  notification: MobileNotification,
  viewer: NotificationViewer = null,
): RouterTarget {
  const type = notification.type.toUpperCase();
  const payload = (notification.payload ?? {}) as Record<string, unknown>;
  if (type === 'PAYMENT_STATUS_UPDATED') {
    let reference = typeof payload.reference === 'string' ? payload.reference : '';
    let gateway = typeof payload.gateway === 'string' ? payload.gateway : '';
    // Some push envelopes include only the registered server-generated path.
    const targetUrl = notification.targetUrl ?? payload.targetUrl;
    if ((!reference || !gateway) && typeof targetUrl === 'string' && targetUrl.startsWith('/bag/payment-return?')) {
      const params = new URLSearchParams(targetUrl.slice('/bag/payment-return?'.length));
      reference = params.get('reference') ?? '';
      gateway = params.get('gateway') ?? '';
    }
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(reference) || !['PAYSTACK', 'FLUTTERWAVE', 'BANK_TRANSFER'].includes(gateway))
      return { pathname: '/payment-history' } as Href;
    return { pathname: '/payment', params: { reference, gateway, statusOnly: '1' } } as Href;
  }
  if (payload.action === 'SUBSCRIPTION_BILLING') {
    return {
      pathname: '/settings/subscriptions',
      params:
        typeof payload.brandId === 'string' ? { brandId: payload.brandId } : {},
    } as Href;
  }
  const target = notification.target;
  const targetType = target?.type;
  const targetId = target?.id ?? null;
  const actorId = notification.actor?.id ?? null;

  /*
    Content review: the brand's own item, so never the shopper view.

    These had no branch and fell through to the generic DESIGN target, which
    opens the public viewer — a brand tapping "sent for review" landed on the
    shopper screen (owner, Nov 2026). Anything still in the brand's hands
    (in review, changes requested, not approved, failed) opens the EDITOR,
    where the reviewer's notes now show; approved/published opens it where
    the brand manages it (see below).
  */
  if (CONTENT_REVIEW_EDIT_TYPES.has(type) || CONTENT_REVIEW_LIVE_TYPES.has(type)) {
    const text = (value: unknown) =>
      typeof value === 'string' && value.trim() ? value.trim() : null;
    const productId = text(payload.productId) ?? (targetType === 'PRODUCT' ? targetId : null);
    const designId =
      text(payload.designId) ??
      text(payload.collectionId) ??
      text(payload.legacyCollectionId) ??
      (targetType === 'DESIGN' || targetType === 'COLLECTION' ? targetId : null);
    if (CONTENT_REVIEW_LIVE_TYPES.has(type)) {
      /*
        Approved/published is still the BRAND's notice about its own piece, so
        it opens where the brand manages it — never the shopper product page or
        design viewer (owner, Nov 2026: "Notifications routing brands to view
        screens. That is bad."). A product opens in the Studio editor, where
        an owner's own product always opens from the catalogue; a design opens
        the catalogue's Public shelf, as on web.
      */
      if (productId) {
        return { pathname: '/studio', params: { routeKey: 'editProduct', productId } } as unknown as Href;
      }
      // The shelf the design now sits on — Private if it was set private —
      // with the card itself blinking (owner, Nov 2026).
      return {
        pathname: '/catalog',
        params: {
          tab: 'Collections',
          visibility: payload.isPrivate === true ? 'Private' : 'Public',
          ...(designId ? { highlightDesign: designId } : {}),
        },
      } as Href;
    } else {
      if (productId) {
        return { pathname: '/studio', params: { routeKey: 'editProduct', productId } } as unknown as Href;
      }
      if (designId) {
        return { pathname: '/designs/[designId]/edit', params: { designId } } as unknown as Href;
      }
    }
    return {
      pathname: '/catalog',
      params: {
        tab: 'Collections',
        visibility: type === 'CONTENT_SUBMITTED_FOR_REVIEW' || type === 'CONTENT_RESUBMITTED' ? 'In Review' : 'Needs Attention',
      },
    } as Href;
  }
  const commentId =
    notification.subTargetId ??
    (typeof payload.commentId === 'string' ? payload.commentId : null);

  // Patch (user↔brand) routing is action-aware and must beat the generic
  // USER-target handler below (which would send every patch notification to the
  // brand catalog regardless of who it is for).
  if (type === 'PATCH') {
    const action = typeof payload.action === 'string' ? payload.action : null;
    const brandId = targetType === 'USER' ? targetId : null;
    if (action === 'USER_PATCH_CONFIRMED' && brandId) {
      // The buyer's own confirmation opens the patched brand's catalog.
      return { pathname: '/catalog/[brandId]', params: { brandId } } as Href;
    }
    if (action === 'PROFILE_PATCHED' || action === 'PROFILE_UNPATCHED') {
      // Brand-facing patch notification opens the patcher's profile.
      if (actorId) {
        return { pathname: '/profile/[id]', params: { id: actorId } } as Href;
      }
      return { pathname: '/(tabs)/me', params: { tab: 'Patches' } } as Href;
    }
  }

  if (targetType === 'COLLECTION_MEDIA') {
    const collectionId = typeof payload.collectionId === 'string' ? payload.collectionId : null;
    if (collectionId) {
      return routeForLegacyCollectionBackedDesignTarget(collectionId, true, commentId);
    }
  }

  if (targetType === 'DESIGN' && targetId) {
    return routeForDesignTarget(targetId, {
      openComments: Boolean(commentId),
      commentId,
    });
  }

  if (targetType === 'COLLECTION' && targetId) {
    // Backend notifications can still use COLLECTION for legacy
    // collection-backed design alerts. Keep routing old payloads to the
    // design alias until Phase D separates persistence.
    return routeForLegacyCollectionBackedDesignTarget(targetId, Boolean(commentId), commentId);
  }

  if (targetType === 'PRODUCT') {
    return routeForProductTarget(notification);
  }

  if (targetType === 'POST' && targetId) {
    return { pathname: '/posts/[postId]', params: { postId: targetId, ...(commentId ? { commentId } : null) } } as unknown as Href;
  }

  if (targetType === 'USER' && targetId) {
    return { pathname: '/catalog/[brandId]', params: { brandId: targetId } } as Href;
  }

  if (type.includes('MESSAGE')) {
    const target = getMessageNotificationTarget({
      ...payload,
      ...(typeof notification.targetUrl === 'string' ? { targetUrl: notification.targetUrl } : null),
    });
    return target ? buildMessageNotificationRoute(target) : ('/(tabs)/inbox' as Href);
  }

  if (type === 'TAG_MENTION') {
    if (actorId) {
      return { pathname: '/catalog/[brandId]', params: { brandId: actorId } } as Href;
    }
  }

  if (
    type === 'PRIVATE_ACCESS_REQUESTED' ||
    type === 'PRIVATE_ACCESS_APPROVED' ||
    type === 'PRIVATE_ACCESS_REJECTED' ||
    type === 'PRIVATE_ACCESS_REVOKED' ||
    type === 'CONTRIBUTION_REQUEST' ||
    type === 'CONTRIBUTION_ACCEPTED' ||
    type === 'CONTRIBUTION_REJECTED' ||
    type === 'COLLECTION_UPLOAD'
  ) {
    if (typeof payload.collectionId === 'string') {
      return routeForLegacyCollectionBackedDesignTarget(payload.collectionId, Boolean(commentId));
    }
  }

  if (type.startsWith('ORDER_') || type.startsWith('CUSTOM_ORDER_')) {
    // Route to the EXACT order when we can identify it (matches the web fix), so
    // taps land on the order screen instead of the generic list. Brand/admin
    // previews (/studio/*, /admin/*) fall through to the buyer orders list, which
    // is the existing safe behaviour for non-buyer recipients on mobile.
    const previewPath = readString(target?.preview);
    const isBuyerContext = !previewPath || previewPath.startsWith('/custom-orders/') || previewPath.startsWith('/orders/');
    const isCustom =
      type.startsWith('CUSTOM_ORDER_') ||
      typeof payload.customOrderId === 'string' ||
      Boolean(previewPath?.startsWith('/custom-orders/'));
    const explicitOrderId =
      (typeof payload.customOrderId === 'string' && payload.customOrderId) ||
      (typeof payload.orderId === 'string' && payload.orderId) ||
      (previewPath ? parseHrefId(previewPath, /\/(?:custom-orders|orders)\/([^/?#]+)/) : null) ||
      null;

    /*
      An extension notification names the REQUEST, and the decision lives on its
      own screen. This branch used to drop `requestId` on the floor and land the
      shopper on the order — which, before extensions were mapped at all, showed
      no sign that anything was waiting on them. That is the reported bug.
    */
    const extensionRequestId =
      typeof payload.requestId === 'string' && payload.requestId ? payload.requestId : null;
    if (
      isBuyerContext &&
      explicitOrderId &&
      extensionRequestId &&
      type === 'CUSTOM_ORDER_EXTENSION_REQUESTED'
    ) {
      return {
        pathname: '/orders/extension/[requestId]',
        params: { requestId: extensionRequestId, orderId: explicitOrderId },
      } as unknown as Href;
    }

    if (isBuyerContext && explicitOrderId) {
      return {
        pathname: '/orders/[orderId]',
        params: {
          orderId: explicitOrderId,
          // Skip the standard-order 404 hop when we already know the kind.
          kind: isCustom ? 'CUSTOM' : 'STANDARD',
        },
      } as Href;
    }
    return '/orders' as Href;
  }

  if (type.startsWith('SIZE_FIT_')) {
    /*
      The reminder to refresh your measurements opens the measurements, and
      every other size-fit notice stays on the profile.

      All of them used to land on the Me tab, because this branch ran before
      the `targetUrl` block and swallowed the whole family. For the SHARE
      notices that is right — the fittings screen has two tabs, measurements
      and sizes, and no shares section, so sending a "someone shared their fit
      with you" notice there would arrive at a screen that cannot show it. For
      the update reminder it is wrong: the measurements ARE its subject, and
      they were left one unnamed tap away.
    */
    if (type === 'SIZE_FIT_UPDATE_REMINDER') {
      return '/fittings' as Href;
    }
    return '/(tabs)/me' as Href;
  }

  if (type.startsWith('BRAND_PATCH_') || type === 'PATCH') {
    return { pathname: '/(tabs)/me', params: { tab: 'Patches' } } as Href;
  }

  if (type === 'FOLLOW' && actorId) {
    return { pathname: '/catalog/[brandId]', params: { brandId: actorId } } as Href;
  }

  if (type === 'PRODUCT_UPLOAD') {
    return routeForProductTarget(notification);
  }

  if (type === 'WISHLIST_PRODUCT_AVAILABLE' || type === 'WISHLIST_PRODUCT_UNAVAILABLE') {
    return routeForProductTarget(notification);
  }

  if (type === 'BAG_ITEM_ADDED' || type === 'BAG_CHECKOUT_REMINDER') {
    return '/checkout' as Href;
  }

  if (type === 'COLLECTION_DELETED') {
    return {
      pathname: '/catalog',
      params: { tab: 'Collections', visibility: 'Drafts' },
    } as Href;
  }

  if (type === 'SIGNUP' && payload.action === 'EMAIL_VERIFIED') {
    const target = notification.targetUrl ?? payload.targetUrl;
    const role = viewer?.role;
    if (role === 'Admin' || role === 'SuperAdmin' || target === '/admin') {
      return '/notifications' as Href;
    }
    return '/settings/account-security' as Href;
  }

  if (type === 'LOGIN' || type === 'LOGOUT' || type === 'LOGOUT_ALL' || type === 'SIGNUP') {
    // Was hard-coded to '/(tabs)/me'. A brand tapping their own "welcome, your
    // account is created" notification therefore landed on the SHOPPER profile
    // rendering their own account — the right data in the wrong home.
    return routeForOwnProfile(viewer);
  }

  if (type.startsWith('VERIFICATION_')) {
    const verificationTarget =
      typeof notification.targetUrl === 'string' ? notification.targetUrl.trim()
        : typeof payload.targetUrl === 'string' ? payload.targetUrl.trim() : '';
    const staffVisit = ['VERIFICATION_VISIT_ASSIGNED', 'VERIFICATION_VISIT_UNASSIGNED',
      'VERIFICATION_VISIT_RESCHEDULE_REQUESTED', 'VERIFICATION_VIDEO_CALL_REQUESTED',
      'VERIFICATION_VISIT_OVERDUE'].includes(type) ||
      (['VERIFICATION_VISIT_CONFIRMED', 'VERIFICATION_VISIT_DECLINED'].includes(type) && payload.audience === 'AGENT') ||
      (['VERIFICATION_VISIT_REMINDER', 'VERIFICATION_VISIT_RESPONSE_DUE'].includes(type) && payload.owes === 'AGENT');
    if (staffVisit || verificationTarget.startsWith('/admin')) {
      return '/notifications' as Href;
    }
    return { pathname: '/studio', params: { routeKey: 'verification' } } as unknown as Href;
  }

  if (typeof notification.targetUrl === 'string' && notification.targetUrl.trim().length > 0) {
    const targetUrl = notification.targetUrl.trim();
    const path = parseTargetUrlPath(targetUrl);
    const designId = parseHrefId(targetUrl, /\/designs\/([^/?#]+)/);
    const collectionId = parseHrefId(targetUrl, /\/collections\/([^/?#]+)/);
    const productId = parseHrefId(targetUrl, /\/products\/([^/?#]+)/);
    const profileId = parseHrefId(targetUrl, /\/profile\/([^/?#]+)/);
    const draftId = parseHrefId(targetUrl, /\/studio\/drafts\/([^/?#]+)/);

    if (designId) {
      return routeForDesignTarget(designId, {
        openComments: Boolean(commentId),
        commentId,
      });
    }
    if (collectionId) {
      // Historical shared links used /collections/:id for design-backed rows.
      // Keep that compatibility path until backend target URLs are fully typed.
      return routeForLegacyCollectionBackedDesignTarget(collectionId, Boolean(commentId), commentId);
    }
    if (productId) {
      return { pathname: '/products/[productId]', params: { productId } } as Href;
    }
    if (profileId) {
      return { pathname: '/catalog/[brandId]', params: { brandId: profileId } } as Href;
    }
    if (draftId) {
      return { pathname: '/designs/[designId]/edit', params: { designId: draftId } } as unknown as Href;
    }
    if (path === '/profile') {
      const tab = new URL(targetUrl, 'https://wiez.mobile').searchParams.get('tab')?.toLowerCase();
      if (tab === 'orders') return '/orders' as Href;
      /*
        The fittings screen itself. The "update your size/fits profile"
        reminder used to arrive as a bare `/profile` and land on the Me tab,
        leaving its subject behind a further tap the notification never named.
      */
      if (tab === 'fits') return '/fittings' as Href;
      return '/(tabs)/me' as Href;
    }
    if (path === '/bag') {
      return '/checkout' as Href;
    }
    const orderId = parseHrefId(targetUrl, /\/orders\/([^/?#]+)/);
    const customOrderId = parseHrefId(targetUrl, /\/custom-orders\/([^/?#]+)/);
    if (orderId || customOrderId) {
      return { pathname: '/orders/[orderId]', params: { orderId: orderId ?? customOrderId } } as Href;
    }
    if (path === '/orders' || path === '/custom-orders') {
      return '/orders' as Href;
    }
    if (path.startsWith('/messages') || path.startsWith('/inbox')) {
      return '/(tabs)/inbox' as Href;
    }
    if (path.startsWith('/settings')) {
      const tabMatch = targetUrl.match(/[?&]tab=([^&#]+)/i);
      const normalizedTab = tabMatch?.[1]?.toLowerCase();
      if (normalizedTab === 'patches') {
        return { pathname: '/(tabs)/me', params: { tab: 'Patches' } } as Href;
      }
      if (normalizedTab === 'notifications' || normalizedTab === 'orders') {
        return normalizedTab === 'orders'
          ? ('/orders' as Href)
          : ('/notifications' as Href);
      }
      return '/(tabs)/me' as Href;
    }
  }

  return '/notifications' as Href;
}

/**
 * Normalize a notification or deep-link payload into message context params.
 * Handles notification payload fields: threadId, conversationId, messageId, orderId,
 * customOrderId, brandId, customerId, actorUserId, etc.
 */
export function normalizeNotificationContext(
  payload: Record<string, unknown> | null | undefined,
  contextOverrides: MessageContextParams = {},
): MessageContextParams {
  const targetUrlContext = parseMessageTargetUrl(payload?.targetUrl ?? contextOverrides.targetUrl);
  if (!payload) {
    return mergeMessageContexts(contextOverrides, targetUrlContext);
  }

  const directContext: MessageContextParams = {
    threadId: readString(payload.threadId),
    conversationId: readString(payload.conversationId),
    messageId: readString(payload.messageId),
    orderId: readString(payload.orderId),
    customOrderId: readString(payload.customOrderId),
    brandId: readString(payload.brandId),
    customerId: readString(payload.customerId),
    actorUserId: readString(payload.actorUserId),
    targetUrl: readString(payload.targetUrl),
    designId: readString(payload.designId),
    productId: readString(payload.productId),
  };

  const context = mergeMessageContexts(
    directContext,
    mergeMessageContexts(targetUrlContext, contextOverrides),
  );
  const hasUnsupportedContext = Boolean((context.designId || context.productId) && !hasSupportedMessageContext(context));

  return {
    ...context,
    _hasUnsupportedContext: hasUnsupportedContext,
  };
}

/**
 * Adapt an Expo push notification `data` payload into the canonical
 * `MobileNotification` shape consumed by `routeForNotification`.
 *
 * The backend (`push-notifications.service.ts buildPushMessage`) ships routing
 * metadata in the push `data` object: `notificationId`, `type`, `target`
 * (`{ type, id, preview }`), `targetUrl`, `subTargetId`, plus per-type routing
 * fields (e.g. `collectionId`, `productId`, `designId`, `orderId`,
 * `customOrderId`, `brandId`, `postId`, `commentId`, `actorId`, and the message
 * routing fields). Mapping it back to a `MobileNotification` lets a tapped push
 * reuse the SAME comprehensive router as the in-app notification inbox, so every
 * notification type routes to exactly the content it references — not just
 * messages.
 *
 * Returns `null` when the payload carries no routable signal at all.
 */
export function buildNotificationFromPushData(
  data: Record<string, unknown> | null | undefined,
): MobileNotification | null {
  if (!data || typeof data !== 'object') return null;

  const type = readString(data.type) ?? readString(data.notificationType);
  const targetUrl = readString(data.targetUrl);

  let target: MobileNotification['target'] = null;
  const rawTarget = data.target;
  if (rawTarget && typeof rawTarget === 'object') {
    const candidate = rawTarget as Record<string, unknown>;
    const targetType = readString(candidate.type);
    const targetId = readString(candidate.id);
    if (targetType && targetId) {
      target = {
        type: targetType as NonNullable<MobileNotification['target']>['type'],
        id: targetId,
        preview: readString(candidate.preview) ?? undefined,
      };
    }
  }

  // Nothing to route on: not a notification payload (e.g. an unrelated data push).
  if (!type && !target && !targetUrl) {
    return null;
  }

  const actorId =
    readString(data.actorUserId) ??
    readString(data.actorId) ??
    (data.actor && typeof data.actor === 'object'
      ? readString((data.actor as Record<string, unknown>).id)
      : null);

  return {
    id: readString(data.notificationId) ?? readString(data.id) ?? '',
    type: type ?? 'SYSTEM',
    message: readString(data.message) ?? '',
    createdAt: new Date().toISOString(),
    isRead: false,
    actor: actorId ? { id: actorId } : null,
    target,
    subTargetId: readString(data.subTargetId) ?? readString(data.commentId) ?? null,
    targetUrl,
    // Pass the full data object through as the payload so `routeForNotification`
    // can read per-type fields (collectionId / productId / designId / orderId /
    // customOrderId / brandId / postId / legacyCollectionId / message fields).
    payload: data,
  };
}

/**
 * Determine the target route for a message notification payload.
 * Prioritizes threadId/conversationId for direct navigation, then falls back
 * to resolver-capable params (messageId, orderId, customOrderId, brandId, etc.)
 * Returns null for generic message notifications without context.
 */
export function getMessageNotificationTarget(
  payload: Record<string, unknown> | null | undefined,
): MessageNotificationTarget | null {
  const context = normalizeNotificationContext(payload);

  // Check for unsupported design/product context first
  if (context._hasUnsupportedContext) {
    return { type: 'unsupported', params: context };
  }

  const { threadId, conversationId, messageId, orderId, customOrderId, brandId, customerId } = context;

  // Direct thread navigation
  if (threadId || conversationId) {
    return { type: 'thread', params: context };
  }

  // Context that can be resolved by the ChatThread resolver
  if (messageId || orderId || customOrderId || brandId || customerId) {
    return { type: 'thread', params: context };
  }

  // Generic message notification without specific context - route to inbox
  if (isMessageNotificationPayload(payload)) {
    return { type: 'inbox', params: context };
  }

  return null;
}
