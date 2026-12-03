import type { AruIconDefinition } from './aruIconTypes';
import { runwayIconDef } from './definitions/runway';
import { marketIconDef } from './definitions/market';
import { bagIconDef } from './definitions/bag';
import { chartsIconDef } from './definitions/charts';
import { inboxIconDef } from './definitions/inbox';
import { meIconDef } from './definitions/me';
import { searchIconDef } from './definitions/search';
import { menuIconDef } from './definitions/menu';
import { sortFilterIconDef } from './definitions/sort-filter';
import { moreOptionsIconDef } from './definitions/more-options';
import { settingsIconDef } from './definitions/settings';
import { threadsIconDef } from './definitions/threads';
import { clipIconDef } from './definitions/clip';
import { commentsChatIconDef } from './definitions/comments-chat';
import { customMadeIconDef } from './definitions/custom-made';
import { dashboardIconDef } from './definitions/dashboard';
import { ordersIconDef } from './definitions/orders';
import { customersStaffIconDef } from './definitions/customers-staff';
import { reviewsIconDef } from './definitions/reviews';
import { analyticsIconDef } from './definitions/analytics';
import { financeIconDef } from './definitions/finance';
import { subscriptionsIconDef } from './definitions/subscriptions';
import { releasedFundsIconDef } from './definitions/released-funds';
import { heldFundsIconDef } from './definitions/held-funds';
import { reservedFundsIconDef } from './definitions/reserved-funds';
import { bankPayoutIconDef } from './definitions/bank-payout';
import { incomingCreditsIconDef } from './definitions/incoming-credits';
import { frozenFundsIconDef } from './definitions/frozen-funds';
import { calendarIconDef } from './definitions/calendar';
import { businessIdentityIconDef } from './definitions/business-identity';
import { protectionIconDef } from './definitions/protection';
import { locationIconDef } from './definitions/location';
import { verificationSealIconDef } from './definitions/verification-seal';
import { storeOpenIconDef } from './definitions/store-open';
import { storeClosedIconDef } from './definitions/store-closed';
import { storeLimitedIconDef } from './definitions/store-limited';
import { creativeFreeIconDef } from './definitions/creative-free';
import { asoOkeIconDef } from './definitions/aso-oke';
import { aruIconDef } from './definitions/aru';
import { igweIconDef } from './definitions/igwe';

export const ARU_ICON_DEFINITIONS = {
  'runway': runwayIconDef,
  'market': marketIconDef,
  'bag': bagIconDef,
  'charts': chartsIconDef,
  'inbox': inboxIconDef,
  'me': meIconDef,
  'search': searchIconDef,
  'menu': menuIconDef,
  'sort-filter': sortFilterIconDef,
  'more-options': moreOptionsIconDef,
  'settings': settingsIconDef,
  'threads': threadsIconDef,
  'clip': clipIconDef,
  'comments-chat': commentsChatIconDef,
  'custom-made': customMadeIconDef,
  'dashboard': dashboardIconDef,
  'orders': ordersIconDef,
  'customers-staff': customersStaffIconDef,
  'reviews': reviewsIconDef,
  'analytics': analyticsIconDef,
  'finance': financeIconDef,
  'subscriptions': subscriptionsIconDef,
  'released-funds': releasedFundsIconDef,
  'held-funds': heldFundsIconDef,
  'reserved-funds': reservedFundsIconDef,
  'bank-payout': bankPayoutIconDef,
  'incoming-credits': incomingCreditsIconDef,
  'frozen-funds': frozenFundsIconDef,
  'calendar': calendarIconDef,
  'business-identity': businessIdentityIconDef,
  'protection': protectionIconDef,
  'location': locationIconDef,
  'verification-seal': verificationSealIconDef,
  'store-open': storeOpenIconDef,
  'store-closed': storeClosedIconDef,
  'store-limited': storeLimitedIconDef,
  'creative-free': creativeFreeIconDef,
  'aso-oke': asoOkeIconDef,
  'aru': aruIconDef,
  'igwe': igweIconDef,
} as const satisfies Record<string, AruIconDefinition>;

export type AruIconName = keyof typeof ARU_ICON_DEFINITIONS;

/**
 * Semantic reuse aliases (one canonical definition serves every matching call site
 * without duplicating geometry).
 */
export const ARU_ICON_ALIASES = {
  'studio-store': ARU_ICON_DEFINITIONS.market,
  'bag-it': ARU_ICON_DEFINITIONS.bag,
  staff: ARU_ICON_DEFINITIONS['customers-staff'],
  customers: ARU_ICON_DEFINITIONS['customers-staff'],
  'studio-messages': ARU_ICON_DEFINITIONS['comments-chat'],
  messages: ARU_ICON_DEFINITIONS['comments-chat'],
  'partial-release': ARU_ICON_DEFINITIONS['custom-made'],
  'verification-seal-storefront': ARU_ICON_DEFINITIONS.market,
  hamburger: ARU_ICON_DEFINITIONS.menu,
  sortFilter: ARU_ICON_DEFINITIONS['sort-filter'],
  more: ARU_ICON_DEFINITIONS['more-options'],
} as const satisfies Record<string, AruIconDefinition>;

export type AruIconAliasName = keyof typeof ARU_ICON_ALIASES;
export type AruIconLookupName = AruIconName | AruIconAliasName;

export const ARU_ICON_LIST: readonly AruIconDefinition[] = Object.values(ARU_ICON_DEFINITIONS);

export function getAruIconDefinition(name: AruIconLookupName): AruIconDefinition {
  if (Object.prototype.hasOwnProperty.call(ARU_ICON_DEFINITIONS, name)) {
    return ARU_ICON_DEFINITIONS[name as AruIconName];
  }
  return ARU_ICON_ALIASES[name as AruIconAliasName];
}
