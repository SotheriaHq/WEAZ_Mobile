import type { MarketSignalEvent } from '@/src/api/MarketApi';
import { analyticsPermitted } from '@/src/privacy/consent';

export const DISCOVERY_SECTION_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const DISCOVERY_MAX_POSITION = 500;
export const DISCOVERY_TOUCH_LIMIT = 200;
export const DISCOVERY_TOUCH_TTL_MS = 24 * 60 * 60 * 1000;

export type DiscoveryTarget = 'PRODUCT' | 'COLLECTION';

export type DiscoveryAttributionFields = {
  sourceSection?: string;
  sourcePosition?: number;
};

const TOUCH_SIGNALS: ReadonlySet<MarketSignalEvent['signalType']> = new Set<MarketSignalEvent['signalType']>([
  'OPEN',
  'CLICK',
  'ITEM_CLICK',
  'SUGGESTION_ITEM_CLICK',
  'ADD_TO_CART',
  'SUGGESTION_ITEM_CART_ADD',
]);

type Touch = { sourceSection: string; sourcePosition?: number; at: number };

const touches = new Map<string, Touch>();

const touchKey = (target: DiscoveryTarget, id: string) => `${target}:${id}`;

const validPosition = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isSafeInteger(value) &&
  value >= 0 &&
  value <= DISCOVERY_MAX_POSITION;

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

export const withDiscoveryAttribution = <T extends object>(
  payload: T,
  target: DiscoveryTarget,
  id: string | null | undefined,
): T & DiscoveryAttributionFields => ({ ...discoveryAttributionFor(target, id), ...payload });

export const clearDiscoveryTouches = (): void => {
  touches.clear();
};
