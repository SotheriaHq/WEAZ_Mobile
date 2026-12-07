import { acceptQueueSnapshot, clearQueueSnapshots } from '@/src/features/orders/queueSnapshotStore';
import { CustomOrderQueueApi, type QueuePresenter } from './CustomOrderQueueApi';
import { syncQueueClock } from '@/src/features/orders/queueClock';
import { apiClient } from './httpClient';
import { markOrdersChanged } from '@/src/features/orders/orderRevision';
import { type Order } from './ProfileApi';

type RecordLike = Record<string, unknown>;
type StandardOrderLike = Order & {
  brand?: { name?: string; logo?: string | null } | null;
  orderCode?: string | null;
  code?: string | null;
  customerName?: string | null;
  updatedAt?: string;
  paymentStatus?: string;
  paidAt?: string | null;
  deliveredAt?: string | null;
  buyerConfirmedDeliveryAt?: string | null;
  paymentReference?: string | null;
  paymentMethod?: string | null;
  financeBreakdown?: RecordLike | null;
  buyerReceipt?: RecordLike | null;
  shippingAddress?: RecordLike | null;
  total?: number;
  orderItems?: unknown[];
  items?: unknown[];
};

export type BuyerOrderKind = 'STANDARD' | 'CUSTOM';

export type OrderScheduleState =
  | 'NOT_STARTED'
  | 'ON_TRACK'
  | 'DUE_SOON'
  | 'OVERDUE'
  | 'DELIVERED'
  | 'CLOSED';

export interface BuyerOrderSchedule {
  expectedProductionAt: string | null;
  expectedDeliveryAt: string | null;
  estimated: boolean;
  productionEstimated: boolean;
  deliveryEstimated: boolean;
  state: OrderScheduleState;
  daysRemaining: number | null;
  daysOverdue: number;
  extensionDaysGranted: number;
}

const EMPTY_SCHEDULE: BuyerOrderSchedule = {
  expectedProductionAt: null,
  expectedDeliveryAt: null,
  estimated: false,
  productionEstimated: false,
  deliveryEstimated: false,
  state: 'NOT_STARTED',
  daysRemaining: null,
  daysOverdue: 0,
  extensionDaysGranted: 0,
};

const SCHEDULE_STATES: ReadonlySet<string> = new Set([
  'NOT_STARTED',
  'ON_TRACK',
  'DUE_SOON',
  'OVERDUE',
  'DELIVERED',
  'CLOSED',
]);

function normalizeSchedule(value: unknown): BuyerOrderSchedule {
  if (!value || typeof value !== 'object') return EMPTY_SCHEDULE;
  const source = value as RecordLike;
  const state = typeof source.state === 'string' ? source.state : '';
  return {
    expectedProductionAt: optionalString(source.expectedProductionAt),
    expectedDeliveryAt: optionalString(source.expectedDeliveryAt),
    estimated: source.estimated === true,
    productionEstimated: source.productionEstimated === true,
    deliveryEstimated: source.deliveryEstimated === true,
    state: (SCHEDULE_STATES.has(state) ? state : 'NOT_STARTED') as OrderScheduleState,
    daysRemaining:
      source.daysRemaining == null ? null : asNumber(source.daysRemaining),
    daysOverdue: asNumber(source.daysOverdue, 0),
    extensionDaysGranted: asNumber(source.extensionDaysGranted, 0),
  };
}

export interface BuyerOrderSummary {
  queue?: QueuePresenter | null;
  id: string;
  kind: BuyerOrderKind;
  title: string;
  brandName: string;
  status: string;
  paymentStatus: string;
  amount: number;
  currency: string;
  createdAt: string;
  updatedAt: string | null;
  itemCount: number;
  thumbnail: string | null;
  progressLabel: string | null;
  sourceLabel: string;
  canConfirmDelivery: boolean;
  schedule: BuyerOrderSchedule;
}

export interface BuyerOrderItem {
  id: string;
  productName: string;
  quantity: number;
  price: number;
  thumbnail: string | null;
  selectedSize: string | null;
  selectedColor: string | null;
  sizeRecommendationSnapshot: RecordLike | null;
}

export interface BuyerStandardOrderDetail {
  kind: 'STANDARD';
  id: string;
  title: string;
  brandName: string;
  status: string;
  paymentStatus: string;
  amount: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  orderCode: string | null;
  paidAt: string | null;
  deliveredAt: string | null;
  buyerConfirmedDeliveryAt: string | null;
  paymentReference: string | null;
  paymentMethod: string | null;
  itemCount: number;
  items: BuyerOrderItem[];
  financeBreakdown: RecordLike | null;
  buyerReceipt: RecordLike | null;
  shippingAddress: RecordLike | null;
  raw: Order;
}

export interface BuyerExtensionRequest {
  id: string;
  targetType: string;
  requestedExtraDays: number;
  reason: string;
  buyerResponseStatus: string;
  buyerCounterDays: number | null;
  buyerNote: string | null;
  brandNote: string | null;
  respondByAt: string | null;
  appliedExtraDays: number | null;
  sequence: number | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface BuyerExtensionPolicy {
  maxDaysPerRequest: number;
  maxApprovedExtensions: number;
  maxTotalDays: number;
  totalExtensionDaysGranted: number;
  approvedExtensionCount: number;
  rushBlocked: boolean;
}

export interface BuyerCustomOrderDetail {
  queue?: QueuePresenter | null;
  kind: 'CUSTOM';
  id: string;
  title: string;
  brandName: string;
  status: string;
  paymentStatus: string;
  amount: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  sourceType: string;
  sourceId: string;
  sourcePrimaryMediaUrl: string | null;
  currentProgressStage: string | null;
  paymentReference: string | null;
  buyerPriceSummary: {
    grandTotal: number;
    vatAmount?: number | null;
    queueJumpFee?: number | null;
    subtotal: number | null;
    shippingFee: number | null;
    rushFee: number | null;
    fabricCharge: number | null;
    currency: string;
  };
  measurementCount: number;
  measurementSnapshot: RecordLike;
  shippingAddress: RecordLike | null;
  contactInfo: RecordLike | null;
  promisedDeliveryAt: string | null;
  promisedProductionAt: string | null;
  originalPromisedDeliveryAt: string | null;
  extensionRequests: BuyerExtensionRequest[];
  extensionPolicy: BuyerExtensionPolicy;
  disputes: Array<{
    id: string;
    status: string;
    reasonType: string;
    openedAt: string | null;
    proposal: {
      resolution: string;
      note: string | null;
      extraDays: number | null;
      consentBy: 'BUYER' | 'BRAND' | 'BOTH' | null;
      respondByAt: string | null;
      buyerConsentAt: string | null;
      buyerDeclinedAt: string | null;
    } | null;
  }>;
  delayDispute: {
    eligible: boolean;
    basis: 'PRODUCTION' | 'DELIVERY' | null;
    availableAt: string | null;
    reason: string;
  };
  schedule: BuyerOrderSchedule;
  buyerAdminNoticeAt: string | null;
  hasUnreadBuyerAdminNotice: boolean;
  adminInterventionAt: string | null;
  adminInterventionReason: string | null;
  adminInterventionResolvedAt: string | null;
  progressEvents: Array<{
    id: string;
    stage: string;
    note: string | null;
    changedAt: string;
  }>;
  timelineEvents: Array<{
    id: string;
    actorType: string;
    eventType: string;
    createdAt: string;
    payload: RecordLike;
  }>;
  raw: RecordLike;
}

export type BuyerOrderDetail = BuyerStandardOrderDetail | BuyerCustomOrderDetail;

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as RecordLike)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

function unwrapCollection<T>(payload: unknown): T[] {
  const unwrapped = unwrap<unknown>(payload);
  if (Array.isArray(unwrapped)) {
    return unwrapped as T[];
  }

  if (unwrapped && typeof unwrapped === 'object') {
    const source = unwrapped as { items?: T[]; data?: T[] };
    if (Array.isArray(source.items)) {
      return source.items;
    }
    if (Array.isArray(source.data)) {
      return source.data;
    }
  }

  return [];
}

function asRecord(value: unknown): RecordLike {
  return value && typeof value === 'object' ? (value as RecordLike) : {};
}

function optionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asString(value: unknown, fallback = ''): string {
  return optionalString(value) ?? fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return fallback;
}

function getHttpStatus(error: unknown): number | null {
  return (error as { response?: { status?: number } })?.response?.status ?? null;
}

function isDeliveryConfirmationPending(status: string): boolean {
  const upper = status.toUpperCase();
  return upper.includes('DELIVERED_PENDING_BUYER_CONFIRMATION') || upper.includes('READY_FOR_DISPATCH') || upper === 'IN_TRANSIT';
}

function normalizeStandardSummary(order: StandardOrderLike): BuyerOrderSummary {
  const firstItem = order.items?.[0];
  const breakdown = asRecord(order.financeBreakdown);
  return {
    id: order.id,
    kind: 'STANDARD',
    title: firstItem?.productName || order.orderCode || order.code || 'Order',
    brandName: order.brand?.name?.trim() || 'ARU store',
    status: order.status || 'UNKNOWN',
    paymentStatus: order.paymentStatus || 'PENDING',
    amount: asNumber(order.totalAmount ?? order.total ?? breakdown.grossAmount ?? 0),
    currency: order.currency || 'NGN',
    createdAt: order.createdAt,
    updatedAt: order.updatedAt ?? null,
    itemCount: order.items?.length ?? 0,
    thumbnail: firstItem?.thumbnail ?? order.brand?.logo ?? null,
    progressLabel: order.deliveredAt
      ? 'Delivered'
      : order.buyerConfirmedDeliveryAt
        ? 'Completed'
        : order.paidAt
          ? 'Processing'
          : 'Placed',
    sourceLabel: 'Standard order',
    canConfirmDelivery: isDeliveryConfirmationPending(order.status),
    schedule: EMPTY_SCHEDULE,
  };
}

function normalizeStandardDetail(raw: unknown): BuyerStandardOrderDetail {
  const order = asRecord(unwrap<unknown>(raw));
  const itemSource = Array.isArray(order.orderItems)
    ? order.orderItems
    : Array.isArray(order.items)
      ? order.items
      : [];

  const items = itemSource.map((entry) => {
    const source = asRecord(entry);
    const nestedProduct = asRecord(source.product);
    return {
      id: asString(source.id),
      productName: asString(source.productName || source.name || nestedProduct.name, 'Item'),
      quantity: asNumber(source.quantity, 1),
      price: asNumber(source.price ?? source.unitPrice),
      thumbnail: optionalString(source.thumbnail || nestedProduct.thumbnail || nestedProduct.coverImage || source.image),
      selectedSize: optionalString(source.selectedSize),
      selectedColor: optionalString(source.selectedColor),
      sizeRecommendationSnapshot:
        source.sizeRecommendationSnapshot && typeof source.sizeRecommendationSnapshot === 'object'
          ? asRecord(source.sizeRecommendationSnapshot)
          : source.orderSizeRecommendationSnapshot && typeof source.orderSizeRecommendationSnapshot === 'object'
            ? asRecord(source.orderSizeRecommendationSnapshot)
            : null,
    };
  });

  const brand = asRecord(order.brand);
  const breakdown = asRecord(order.financeBreakdown);

  return {
    kind: 'STANDARD',
    id: asString(order.id),
    title: asString(order.orderCode || order.code || items[0]?.productName || 'Order', 'Order'),
    brandName: asString(brand.name, 'ARU store'),
    status: asString(order.status, 'UNKNOWN'),
    paymentStatus: asString(order.paymentStatus ?? breakdown.paymentStatus, 'PENDING'),
    amount: asNumber(order.totalAmount ?? order.total ?? breakdown.grossAmount ?? 0),
    currency: asString(order.currency, 'NGN'),
    createdAt: asString(order.createdAt),
    updatedAt: asString(order.updatedAt, asString(order.createdAt)),
    orderCode: optionalString(order.orderCode ?? order.code),
    paidAt: optionalString(order.paidAt),
    deliveredAt: optionalString(order.deliveredAt),
    buyerConfirmedDeliveryAt: optionalString(order.buyerConfirmedDeliveryAt),
    paymentReference: optionalString(order.paymentReference),
    paymentMethod: optionalString(order.paymentMethod),
    itemCount: items.length,
    items,
    financeBreakdown: order.financeBreakdown && typeof order.financeBreakdown === 'object' ? asRecord(order.financeBreakdown) : null,
    buyerReceipt: order.buyerReceipt && typeof order.buyerReceipt === 'object' ? asRecord(order.buyerReceipt) : null,
    shippingAddress: order.shippingAddress && typeof order.shippingAddress === 'object' ? asRecord(order.shippingAddress) : null,
    raw: order as unknown as StandardOrderLike,
  };
}

function readCustomSource(item: RecordLike) {
  const nested = asRecord(item.source);
  return {
    type: optionalString(nested.type) ?? optionalString(item.sourceType),
    id: optionalString(nested.id) ?? optionalString(item.sourceId),
    title: optionalString(nested.title) ?? optionalString(item.sourceTitle),
    primaryMediaUrl:
      optionalString(nested.primaryMediaUrl) ?? optionalString(item.sourcePrimaryMediaUrl),
    brandName: optionalString(nested.brandName) ?? optionalString(item.sourceBrandName),
  };
}

function normalizeCustomSummary(item: RecordLike): BuyerOrderSummary | null {
  const id = optionalString(item.id);
  if (!id) return null;

  const source = readCustomSource(item);
  const brand = asRecord(item.brand);
  const summary = asRecord(item.buyerPriceSummary);

  return {
    id,
    kind: 'CUSTOM',
    title: source.title ?? 'Custom order',
    brandName: optionalString(brand.name) ?? source.brandName ?? 'ARU store',
    status: asString(item.status, 'UNKNOWN'),
    paymentStatus: asString(item.paymentStatus, 'PENDING'),
    amount: asNumber(summary.grandTotal ?? 0),
    currency: asString(summary.currency, 'NGN'),
    createdAt: asString(item.createdAt),
    updatedAt: optionalString(item.updatedAt),
    itemCount: asNumber(item.measurementCount, 0),
    thumbnail: source.primaryMediaUrl,
    progressLabel: optionalString(item.currentProgressStage),
    sourceLabel: source.type === 'PRODUCT' ? 'Custom product order' : 'Custom design order',
    canConfirmDelivery: isDeliveryConfirmationPending(asString(item.status, '')),
    queue: acceptQueueSnapshot(asString(item.id), item.queue as QueuePresenter | null | undefined),
    schedule: normalizeSchedule(item.schedule),
  };
}

function normalizeCustomDetail(raw: unknown): BuyerCustomOrderDetail {
  const item = asRecord(unwrap<unknown>(raw));
  const source = asRecord(item.source);
  const summary = asRecord(item.buyerPriceSummary);
  const brand = asRecord(item.brand);

  const progressEvents = Array.isArray(item.progressEvents)
    ? item.progressEvents.map((entry) => {
        const sourceEntry = asRecord(entry);
        return {
          id: asString(sourceEntry.id),
          stage: asString(sourceEntry.stage),
          note: optionalString(sourceEntry.note),
          changedAt: asString(sourceEntry.changedAt),
        };
      })
    : [];

  const timelineEvents = Array.isArray(item.timelineEvents)
    ? item.timelineEvents.map((entry) => {
        const sourceEntry = asRecord(entry);
        return {
          id: asString(sourceEntry.id),
          actorType: asString(sourceEntry.actorType),
          eventType: asString(sourceEntry.eventType),
          createdAt: asString(sourceEntry.createdAt),
          payload: asRecord(sourceEntry.payloadJson),
        };
      })
    : [];

  const extensionRequests = Array.isArray(item.extensionRequests)
    ? item.extensionRequests.map((entry) => {
        const request = asRecord(entry);
        return {
          id: asString(request.id),
          targetType: asString(request.targetType, 'PRODUCTION'),
          requestedExtraDays: asNumber(request.requestedExtraDays ?? 0),
          reason: asString(request.reason),
          buyerResponseStatus: asString(request.buyerResponseStatus, 'OPEN'),
          buyerCounterDays:
            request.buyerCounterDays != null ? asNumber(request.buyerCounterDays) : null,
          buyerNote: optionalString(request.buyerNote),
          brandNote: optionalString(request.brandNote),
          respondByAt: optionalString(request.respondByAt),
          appliedExtraDays:
            request.appliedExtraDays != null ? asNumber(request.appliedExtraDays) : null,
          sequence: request.sequence != null ? asNumber(request.sequence) : null,
          resolvedAt: optionalString(request.resolvedAt),
          createdAt: asString(request.createdAt),
        };
      })
    : [];

  const policy = asRecord(item.extensionPolicy);
  const delayDispute = asRecord(item.delayDispute);

  return {
    kind: 'CUSTOM',
    id: asString(item.id),
    title: asString(source.title, 'Custom order'),
    brandName: asString(brand.name || source.brandName, 'ARU store'),
    status: asString(item.status, 'UNKNOWN'),
    paymentStatus: asString(item.paymentStatus, 'PENDING'),
    amount: asNumber(summary.grandTotal ?? 0),
    currency: asString(summary.currency, 'NGN'),
    createdAt: asString(item.createdAt),
    updatedAt: asString(item.updatedAt, asString(item.createdAt)),
    sourceType: asString(source.type),
    sourceId: asString(source.id),
    sourcePrimaryMediaUrl: optionalString(source.primaryMediaUrl),
    currentProgressStage: optionalString(item.currentProgressStage),
    paymentReference: optionalString(item.paymentReference),
    buyerPriceSummary: {
      grandTotal: asNumber(summary.grandTotal ?? 0),
      vatAmount: summary.vatAmount == null ? null : asNumber(summary.vatAmount),
      queueJumpFee: summary.queueJumpFee == null ? null : asNumber(summary.queueJumpFee),
      subtotal: summary.subtotal != null ? asNumber(summary.subtotal) : null,
      shippingFee: summary.shippingFee != null ? asNumber(summary.shippingFee) : null,
      rushFee: summary.rushFee != null ? asNumber(summary.rushFee) : null,
      fabricCharge: summary.fabricCharge != null ? asNumber(summary.fabricCharge) : null,
      currency: asString(summary.currency, 'NGN'),
    },
    measurementCount: Object.keys(asRecord(item.measurementSnapshot)).length,
    measurementSnapshot: asRecord(item.measurementSnapshot),
    shippingAddress: item.shippingAddress && typeof item.shippingAddress === 'object' ? asRecord(item.shippingAddress) : null,
    contactInfo: item.contactInfo && typeof item.contactInfo === 'object' ? asRecord(item.contactInfo) : null,
    promisedDeliveryAt: optionalString(item.promisedDeliveryAt),
    promisedProductionAt: optionalString(item.promisedProductionAt),
    originalPromisedDeliveryAt: optionalString(item.originalPromisedDeliveryAt),
    extensionRequests,
    extensionPolicy: {
      maxDaysPerRequest: asNumber(policy.maxDaysPerRequest ?? 3),
      maxApprovedExtensions: asNumber(policy.maxApprovedExtensions ?? 2),
      maxTotalDays: asNumber(policy.maxTotalDays ?? 6),
      totalExtensionDaysGranted: asNumber(policy.totalExtensionDaysGranted ?? 0),
      approvedExtensionCount: asNumber(policy.approvedExtensionCount ?? 0),
      rushBlocked: policy.rushBlocked === true,
    },
    disputes: Array.isArray(item.disputes)
      ? item.disputes.map((entry) => {
          const dispute = asRecord(entry);
          const proposal = asRecord(dispute.proposal);
          return {
            id: asString(dispute.id),
            status: asString(dispute.status, 'OPEN'),
            reasonType: asString(dispute.reasonType),
            openedAt: optionalString(dispute.openedAt),
            proposal: dispute.proposal
              ? {
                  resolution: asString(proposal.resolution),
                  note: optionalString(proposal.note),
                  extraDays:
                    proposal.extraDays != null ? asNumber(proposal.extraDays) : null,
                  consentBy:
                    proposal.consentBy === 'BUYER' ||
                    proposal.consentBy === 'BRAND' ||
                    proposal.consentBy === 'BOTH'
                      ? proposal.consentBy
                      : null,
                  respondByAt: optionalString(proposal.respondByAt),
                  buyerConsentAt: optionalString(proposal.buyerConsentAt),
                  buyerDeclinedAt: optionalString(proposal.buyerDeclinedAt),
                }
              : null,
          };
        })
      : [],
    delayDispute: {
      eligible: delayDispute.eligible === true,
      basis:
        delayDispute.basis === 'DELIVERY' || delayDispute.basis === 'PRODUCTION'
          ? delayDispute.basis
          : null,
      availableAt: optionalString(delayDispute.availableAt),
      reason: asString(delayDispute.reason, 'NOT_LATE_YET'),
    },
    queue: acceptQueueSnapshot(asString(item.id), item.queue as QueuePresenter | null | undefined),
    schedule: normalizeSchedule(item.schedule),
    buyerAdminNoticeAt: optionalString(item.buyerAdminNoticeAt),
    hasUnreadBuyerAdminNotice: item.hasUnreadBuyerAdminNotice === true,
    adminInterventionAt: optionalString(item.adminInterventionAt),
    adminInterventionReason: optionalString(item.adminInterventionReason),
    adminInterventionResolvedAt: optionalString(item.adminInterventionResolvedAt),
    progressEvents,
    timelineEvents,
    raw: item,
  };
}

export function toBuyerOrderSummary(detail: BuyerOrderDetail): BuyerOrderSummary {
  if (detail.kind === 'STANDARD') {
    return {
      id: detail.id,
      kind: 'STANDARD',
      title: detail.title,
      brandName: detail.brandName,
      status: detail.status,
      paymentStatus: detail.paymentStatus,
      amount: detail.amount,
      currency: detail.currency,
      createdAt: detail.createdAt,
      updatedAt: detail.updatedAt,
      itemCount: detail.itemCount,
      thumbnail: detail.items[0]?.thumbnail ?? null,
      progressLabel: detail.deliveredAt
        ? 'Delivered'
        : detail.buyerConfirmedDeliveryAt
          ? 'Completed'
          : detail.paidAt
            ? 'Processing'
            : 'Placed',
      sourceLabel: 'Standard order',
      canConfirmDelivery: isDeliveryConfirmationPending(detail.status),
      schedule: EMPTY_SCHEDULE,
    };
  }

  return {
    id: detail.id,
    kind: 'CUSTOM',
    title: detail.title,
    brandName: detail.brandName,
    status: detail.status,
    paymentStatus: detail.paymentStatus,
    amount: detail.amount,
    currency: detail.currency,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    itemCount: detail.measurementCount,
    thumbnail: detail.sourcePrimaryMediaUrl,
    progressLabel: detail.currentProgressStage,
    sourceLabel: detail.sourceType === 'PRODUCT' ? 'Custom product order' : 'Custom design order',
    canConfirmDelivery: isDeliveryConfirmationPending(detail.status),
    queue: detail.queue,
    schedule: detail.schedule,
  };
}

let customOrdersUnavailable = false;
let customOrderSessionRevision = 0;

async function listCustomOrders(page = 1, limit = 50): Promise<BuyerOrderSummary[]> {
  if (customOrdersUnavailable) return [];
  const sessionRevision = customOrderSessionRevision;

  try {
    const response = await apiClient.get('/custom-orders', {
      params: { page, limit },
    });
    if (sessionRevision !== customOrderSessionRevision) return [];
    const items = unwrapCollection<unknown>(response.data);

    const rows = items
      .map((entry) => normalizeCustomSummary(asRecord(entry)))
      .filter((entry): entry is BuyerOrderSummary => Boolean(entry));
    const missing = rows.filter((row) => !row.queue);
    const queues = missing.length ? await CustomOrderQueueApi.summaries(missing.map((row) => row.id)) : {};
    if (sessionRevision !== customOrderSessionRevision) return [];
    return rows.map((row) => {
      const queue = acceptQueueSnapshot(row.id, row.queue ?? queues[row.id]);
      if (queue?.serverNow) syncQueueClock(queue.serverNow);
      return { ...row, queue };
    });
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (status === 400 || status === 403) {
      if (sessionRevision === customOrderSessionRevision) customOrdersUnavailable = true;
      return [];
    }
    throw error;
  }
}

export function resetCustomOrdersAvailability() {
  customOrdersUnavailable = false;
  customOrderSessionRevision += 1;
  clearQueueSnapshots();
}

async function listStandardOrders(page = 1, limit = 50): Promise<BuyerOrderSummary[]> {
  const response = await apiClient.get('/store/orders', {
    params: { page, limit },
  });

  const items = unwrapCollection<StandardOrderLike>(response.data);
  return items.map((order) => normalizeStandardSummary(order));
}

export const BuyerOrdersApi = {
  async list(options?: { limit?: number; page?: number }): Promise<BuyerOrderSummary[]> {
    const limit = Math.max(1, Math.min(options?.limit ?? 50, 50));
    const [standardOrders, customOrders] = await Promise.all([
      listStandardOrders(options?.page ?? 1, limit),
      listCustomOrders(options?.page ?? 1, limit),
    ]);

    const merged: BuyerOrderSummary[] = [
      ...customOrders,
      ...standardOrders,
    ];

    merged.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
    return options?.page ? merged : merged.slice(0, limit);
  },

  async getById(
    orderId: string,
    options?: { prefer?: 'STANDARD' | 'CUSTOM' },
  ): Promise<BuyerOrderDetail> {
    const prefer = options?.prefer ?? 'STANDARD';
    const tryCustom = async () => {
      const response = await apiClient.get(`/custom-orders/${orderId}`);
      const detail = normalizeCustomDetail(response.data);
      detail.queue = acceptQueueSnapshot(orderId, detail.queue ?? await CustomOrderQueueApi.get(orderId));
      if (detail.queue?.serverNow) syncQueueClock(detail.queue.serverNow);
      return detail;
    };
    const tryStandard = async () => {
      const response = await apiClient.get(`/store/orders/${orderId}`);
      return normalizeStandardDetail(response.data);
    };

    if (prefer === 'CUSTOM') {
      try {
        return await tryCustom();
      } catch (error) {
        if (getHttpStatus(error) !== 404) {
          throw error;
        }
        return tryStandard();
      }
    }

    try {
      return await tryStandard();
    } catch (error) {
      if (getHttpStatus(error) !== 404) {
        throw error;
      }
      return tryCustom();
    }
  },

  async respondToExtension(
    orderId: string,
    requestId: string,
    payload: { response: 'ACCEPTED' | 'REJECTED'; note?: string },
  ): Promise<BuyerCustomOrderDetail> {
    const response = await apiClient.post(
      `/custom-orders/${orderId}/extension-requests/${requestId}/respond`,
      payload,
    );
    const detail = normalizeCustomDetail(response.data);
    markOrdersChanged({ summary: toBuyerOrderSummary(detail) });
    return detail;
  },

  async reportDelay(
    orderId: string,
    payload: { basis: 'PRODUCTION' | 'DELIVERY' | null; description: string },
  ): Promise<BuyerCustomOrderDetail> {
    const response = await apiClient.post(`/custom-orders/${orderId}/report-issue`, {
      issueType: payload.basis === 'DELIVERY' ? 'NON_DELIVERY' : 'UNREASONABLE_DELAY',
      description: payload.description,
      evidenceJson: {},
    });
    const detail = normalizeCustomDetail(response.data);
    markOrdersChanged({ summary: toBuyerOrderSummary(detail) });
    return detail;
  },

  async respondToDisputeProposal(
    orderId: string,
    disputeId: string,
    accept: boolean,
  ): Promise<BuyerCustomOrderDetail> {
    const response = await apiClient.post(
      `/custom-orders/${orderId}/disputes/${disputeId}/proposal/respond`,
      { accept },
    );
    const detail = normalizeCustomDetail(response.data);
    markOrdersChanged({ summary: toBuyerOrderSummary(detail) });
    return detail;
  },

  async closeDelayDispute(
    orderId: string,
    disputeId: string,
    note?: string,
  ): Promise<BuyerCustomOrderDetail> {
    const response = await apiClient.post(
      `/custom-orders/${orderId}/disputes/${disputeId}/close`,
      { note },
    );
    const detail = normalizeCustomDetail(response.data);
    markOrdersChanged({ summary: toBuyerOrderSummary(detail) });
    return detail;
  },

  async ackAdminNotices(orderId: string): Promise<BuyerCustomOrderDetail> {
    const response = await apiClient.post(`/custom-orders/${orderId}/admin-notices/ack`);
    const detail = normalizeCustomDetail(response.data);
    markOrdersChanged({ summary: toBuyerOrderSummary(detail) });
    return detail;
  },

  async confirmDelivery(order: BuyerOrderDetail, note?: string): Promise<BuyerOrderDetail> {
    if (order.kind === 'STANDARD') {
      const response = await apiClient.post(`/store/orders/${order.id}/confirm-delivery`, { note });
      const detail = normalizeStandardDetail(response.data);
      markOrdersChanged({ summary: toBuyerOrderSummary(detail) });
      return detail;
    }

    const response = await apiClient.post(`/custom-orders/${order.id}/confirm-delivery`, { note });
    const detail = normalizeCustomDetail(response.data);
    markOrdersChanged({ summary: toBuyerOrderSummary(detail) });
    return detail;
  },
};
