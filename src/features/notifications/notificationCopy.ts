
export type NotificationSegmentKind =
  | 'plain'
  /** The person or brand who acted — the primary thing being scanned for. */
  | 'actor'
  /** The design, product, order or collection acted upon. */
  | 'content'
  /** The user's own words quoted back (a comment excerpt). */
  | 'quote';

export type NotificationSegment = {
  text: string;
  kind: NotificationSegmentKind;
};

const plain = (text: string): NotificationSegment => ({ text, kind: 'plain' });
const actor = (text: string): NotificationSegment => ({ text, kind: 'actor' });
const content = (text: string): NotificationSegment => ({ text, kind: 'content' });
const quote = (text: string): NotificationSegment => ({ text, kind: 'quote' });

export type NotificationCopySource = {
  type: string;
  message?: string | null;
  actorName: string;
  contentTitle?: string | null;
  excerpt?: string | null;
};

const target = (contentTitle: string | null | undefined, fallback: string): NotificationSegment =>
  contentTitle && contentTitle.trim() ? content(contentTitle.trim()) : plain(fallback);

const QUOTED_SPLIT = /(“[^”]+”|"[^"]+")/;
const QUOTED_WHOLE = /^(“[^”]+”|"[^"]+")$/;

export function splitQuotedTitles(text: string): NotificationSegment[] {
  return text
    .split(QUOTED_SPLIT)
    .filter((part) => part.length > 0)
    .map((part) => (QUOTED_WHOLE.test(part) ? content(part) : plain(part)));
}

export function describeNotificationSegments(
  source: NotificationCopySource,
): NotificationSegment[] {
  const type = source.type.toUpperCase();
  const name = source.actorName;
  const excerpt = source.excerpt?.trim() ? source.excerpt.trim() : null;

  if (type.includes('FOLLOW')) {
    return [actor(name), plain(' patched you.')];
  }

  if (type.includes('COMMENT')) {
    const segments: NotificationSegment[] = [
      actor(name),
      plain(' commented on '),
      target(source.contentTitle, 'your design'),
    ];
    if (excerpt) {
      segments.push(plain(': '), quote(`“${excerpt}”`));
    } else {
      segments.push(plain('.'));
    }
    return segments;
  }

  if (type.includes('THREAD')) {
    return [
      actor(name),
      plain(' threaded '),
      target(source.contentTitle, 'your design'),
      plain('.'),
    ];
  }

  if (type.includes('TAG_MENTION')) {
    return [actor(name), plain(' mentioned you in new activity.')];
  }

  if (source.message && source.message.trim()) {
    return splitQuotedTitles(source.message.trim());
  }

  if (type.includes('PATCH')) {
    return [actor(name), plain(' updated a patch request.')];
  }
  if (type.startsWith('ORDER_')) {
    return [plain('Your order has new activity.')];
  }
  if (type.startsWith('CUSTOM_ORDER_')) {
    return [plain('Your custom order has new activity.')];
  }
  if (type.includes('MESSAGE')) {
    return [actor(name), plain(' sent you a message.')];
  }
  if (type.includes('SIZE_FIT')) {
    return [actor(name), plain(' updated size-fit activity.')];
  }

  return [actor(name), plain(' sent you a notification.')];
}

export function describeNotificationCategory(type: string): string {
  const value = type.toUpperCase();

  if (value.startsWith('BAG_')) return 'Bag';
  if (value.startsWith('CUSTOM_ORDER_')) return 'Custom order';
  if (value.startsWith('ORDER_')) return 'Order';
  if (value.startsWith('MESSAGE_')) return 'Messages';
  if (value.startsWith('SIZE_FIT')) return 'Size & fit';
  if (value.startsWith('WISHLIST_')) return 'Wishlist';
  if (value.startsWith('VERIFICATION_')) return 'Verification';
  if (value.startsWith('REVIEW_')) return 'Reviews';
  if (
    value.startsWith('CONTENT_') ||
    value.startsWith('COLLECTION_') ||
    value.startsWith('PRODUCT_')
  ) {
    return 'Content';
  }
  if (['LOGIN', 'LOGOUT', 'LOGOUT_ALL', 'SIGNUP'].includes(value)) {
    return 'Account';
  }
  if (
    ['COMMENT', 'THREAD', 'FOLLOW', 'PATCH', 'TAG_MENTION'].includes(value)
  ) {
    return 'Activity';
  }

  const words = type.replace(/_/g, ' ').trim().toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Update';
}

export function describeNotificationText(source: NotificationCopySource): string {
  return describeNotificationSegments(source)
    .map((segment) => segment.text)
    .join('');
}
