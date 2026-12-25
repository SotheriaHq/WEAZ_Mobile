import { MobileStoreApi, type BagCount, type BagSourceType, type ProductBagStatus } from '@/src/api/StoreApi';
import type { SessionRequestConfig } from '@/src/api/httpClient';
import type { SizeRecommendationSnapshot } from '@/src/api/ProfileApi';

export type AddStandardBagPayload = {
  productId: string;
  size?: string;
  color?: string;
  qty?: number;
  sizeRecommendationSnapshot?: SizeRecommendationSnapshot | Record<string, unknown>;
  manualOverrideReason?: string;
  measurementOverrideAccepted?: boolean;
};

export type AddCustomOrderBagPayload = {
  checkoutIntentId: string;
  configurationId: string;
  configurationVersionId?: string;
  measurementValues: Record<string, number>;
  shippingAddress: Record<string, unknown>;
  contactInfo: Record<string, unknown>;
  customerName: string;
  noDirectMatchAcknowledged?: boolean;
  queueJumpSelected?: boolean;
    previousOrderId?: string;
};

export async function prepareBag(productId: string, config?: SessionRequestConfig): Promise<ProductBagStatus> {
  return MobileStoreApi.getProductBagStatus(productId, config);
}

export async function prepareSourceBag(sourceType: BagSourceType, sourceId: string, config?: SessionRequestConfig): Promise<ProductBagStatus> {
  return MobileStoreApi.getSourceBagStatus(sourceType, sourceId, config);
}

export async function getBagCount(config?: SessionRequestConfig): Promise<BagCount> {
  return MobileStoreApi.getBagCount(config);
}

export async function addStandard({
  productId,
  size,
  color,
  qty = 1,
  sizeRecommendationSnapshot,
  manualOverrideReason,
  measurementOverrideAccepted,
}: AddStandardBagPayload, config?: SessionRequestConfig) {
  return MobileStoreApi.addToCart({
    productId,
    quantity: qty,
    selectedSize: size,
    selectedColor: color,
    sizeRecommendationSnapshot,
    manualOverrideReason,
    measurementOverrideAccepted,
  }, config);
}

export async function addCustomOrder(config: AddCustomOrderBagPayload, request?: SessionRequestConfig) {
  return MobileStoreApi.addCustomOrderToBag(config, request);
}

export const baggingService = {
  prepareBag,
  prepareSourceBag,
  getBagCount,
  addStandard,
  addCustomOrder,
};

export default baggingService;
