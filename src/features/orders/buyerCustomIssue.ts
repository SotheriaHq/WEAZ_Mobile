export type CustomIssueType = 'MEASUREMENT_NON_COMPLIANCE' | 'MATERIAL_DEFECT' | 'UNFINISHED_WORK' | 'WRONG_ITEM' | 'OTHER';

const issueStates = new Set([
  'PENDING_BRAND_ACCEPTANCE', 'ACCEPTED', 'IN_PRODUCTION', 'READY_FOR_DISPATCH',
  'IN_TRANSIT', 'DELIVERED_PENDING_BUYER_CONFIRMATION', 'DELIVERY_ISSUE_REPORTED',
]);

export const MAX_CUSTOM_ISSUE_PHOTOS = 3;
export const approvedPhotoType = (value: string) => ['image/jpeg', 'image/png', 'image/webp'].includes(value);

export function canReportCustomIssue(order: { status: string; paymentStatus: string; buyerAcceptanceWindowEndsAt?: string | null }, now = Date.now()) {
  if (order.paymentStatus !== 'PAID' || !issueStates.has(order.status)) return false;
  return order.status !== 'DELIVERED_PENDING_BUYER_CONFIRMATION' ||
    Boolean(order.buyerAcceptanceWindowEndsAt && Date.parse(order.buyerAcceptanceWindowEndsAt) >= now);
}

export async function collectCustomIssuePhotoIds<T extends { id?: string }>(
  photos: readonly T[], stillAllowed: () => boolean, upload: (photo: T) => Promise<string>,
) {
  if (!photos.length || photos.length > MAX_CUSTOM_ISSUE_PHOTOS) throw new Error('Attach between one and three photos');
  const ids: string[] = [];
  for (const photo of photos) {
    if (!stillAllowed()) throw new Error('The order or session changed');
    const id = photo.id ?? await upload(photo);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('Photo upload not confirmed');
    ids.push(id);
  }
  if (!stillAllowed()) throw new Error('The order or session changed');
  return [...new Set(ids)];
}
