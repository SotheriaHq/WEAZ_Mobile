import type { MarketSignalEvent } from '@/src/api/MarketApi';
import { analyticsPermitted } from '@/src/privacy/consent';

/**
 * Discovery attribution: which Market section a bag line came from. The cart
 * and bag-all endpoints accept `sourceSection`/`sourcePosition`; the server
 * keeps the first touch per bag line and the offline evaluator reads it.
 *
 * It is first-party analytics, recorded only from signals that consent already
 * let through and attached only while consent still allows it. It never
 * affects price, stock or whether an add succeeds. The memory lives only
 * while the app runs, bounded and short-lived; logout and consent withdrawal clear it.
 *
 * Shapes match the server's validation exactly (a malformed value would fail
 * the whole add), so anything else is left out rather than sent.
 */
export const DISCOVERY_SECTION_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const DISCOVERY_MAX_POSITION = 500;
export const DISCOVERY_TOUCH_LIMIT = 200;
export const DISCOVERY_TOUCH_TTL_MS = 24 * 60 * 60 * 1000;

export type DiscoveryTarget = 'PRODUCT' | 'COLLECTION';

export type DiscoveryAttributionFields = {
  sourceSection?: string;
  sourcePosition?: number;
};

/** Signals that mean a person acted on a card inside a section. */
const TOUCH_SIGNALS: ReadonlySet<MarketSignalEvent['signalType']> = new Set<MarketSignalEvent['signalType']>([
  'OPEN',
  'CLICK',
  'ITEM_CLICK',
  'SUGGESTION_ITEM_CLICK',
  'ADD_TO_CART',
  'SUGGESTION_ITEM_CART_ADD',
]);

type Touch = { sourceSection: string; sourcePosition?: number; at: number };

/** Insertion-ordered: the oldest touch is evicted first. */
const touches = new Map<string, Touch>();

const touchKey = (target: DiscoveryTarget, id: string) => `${target}:${id}`;

const validPosition = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isSafeInteger(value) &&
  value >= 0 &&
  value <= DISCOVERY_MAX_POSITION;

/** Remembers the latest section touch for a product or collection card. */
export const recordDiscoveryTouch = (event: MarketSignalEvent): void => {
  if (event.targetType !== 'PRODUCT' && event.targetType !== 'COLLECTION') return;
  if (!TOUCH_SIGNALS.has(event.signalType)) return;
  const section = event.sectionKey ?? event.suggestionBlockKey;
  if (typeof section !== 'string' || !DISCOVERY_SECTION_PATTERN.test(section)) return;
  const id = String(event.targetId ?? '').trim();
  if (!id) return;
  const key = touchKey(event.targetType, id);
  touches.delete(key);
  touches.set(key, {
    sourceSection: section,
    ...(validPosition(event.position) ? { sourcePosition: event.position } : {}),
    at: Date.now(),
  });
  while (touches.size > DISCOVERY_TOUCH_LIMIT) {
    const oldest = touches.keys().next().value;
    if (oldest === undefined) break;
    touches.delete(oldest);
  }
};

/** The fields to send with an add, or none. */
export const discoveryAttributionFor = (
  target: DiscoveryTarget,
  id: string | null | undefined,
): DiscoveryAttributionFields => {
  if (!id || !analyticsPermitted()) return {};
  const key = touchKey(target, id);
  const touch = touches.get(key);
  if (!touch) return {};
  if (Date.now() - touch.at > DISCOVERY_TOUCH_TTL_MS) {
    touches.delete(key);
    return {};
  }
  return touch.sourcePosition === undefined
    ? { sourceSection: touch.sourceSection }
    : { sourceSection: touch.sourceSection, sourcePosition: touch.sourcePosition };
};

/** The payload plus attribution; values the caller set explicitly win. */
export const withDiscoveryAttribution = <T extends object>(
  payload: T,
  target: DiscoveryTarget,
  id: string | null | undefined,
): T & DiscoveryAttributionFields => ({ ...discoveryAttributionFor(target, id), ...payload });

export const clearDiscoveryTouches = (): void => {
  touches.clear();
};
