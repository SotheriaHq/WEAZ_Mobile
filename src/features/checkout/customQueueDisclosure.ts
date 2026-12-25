import type { UnifiedCheckoutQuote, UnifiedCheckoutQuoteLine } from '@/src/api/PaymentApi';

export const CUSTOM_QUEUE_DISCLOSURE_REQUOTE_REQUIRED = 'CUSTOM_QUEUE_DISCLOSURE_REQUOTE_REQUIRED';
export const CUSTOM_QUEUE_DISCLOSURE_VERSION = 'CUSTOM_QUEUE_WAIT_V1';
export type CustomQueueDisclosureAcceptance = { quoteId: string; version: string; digest: string; accepted: true };
export type CustomQueueDisclosureTerms = {
  waitingDays: number; retainOpensHoursBeforeExpiry: number; retainClosesHoursBeforeExpiry: number;
  cancellationVatWithheld: boolean; garmentDeductionPercent: number; jumpDeductionPercent: number;
  deliveryRefundedInFull: boolean; paidPriorityPercent: number; maxConsecutivePriorityPromotions: number;
  capturedBeforeActive: true; laneAndDatesNotGuaranteed: true;
  paidJumpOptional: true; shopperCancellationProcessingFeeRefunded: false; companyCausedPaymentRecoverySeparatePolicy: true;
};
export type CustomQueueDisclosureLine = {
  lineId: string; brandId: string; brandName: string | null;
  advisory: 'CAPACITY_AVAILABLE_NOW' | 'WAIT_EXPECTED'; protectedUpNext: boolean; waitingCount: number;
  prioritySelected: boolean; priorityAvailable: boolean; jumpFeeMinor: number; lineTotalMinor: number; currency: string;
};
export type AvailableCustomQueueDisclosure = {
  status: 'AVAILABLE'; required: boolean; quoteId: string; version: typeof CUSTOM_QUEUE_DISCLOSURE_VERSION;
  paymentPolicyVersion: string; digest: string; expiresAt: string; quotedAt: string;
  terms: CustomQueueDisclosureTerms; lines: CustomQueueDisclosureLine[];
};
export type CustomQueueDisclosure = AvailableCustomQueueDisclosure | {status:'UNAVAILABLE';required:boolean;reason:'QUEUE_ADVISORY_UNAVAILABLE'};
export type QueueDisclosureState = {kind:'absent'} | {kind:'invalid'} | {kind:'unavailable';required:boolean} | {kind:'available';offer:AvailableCustomQueueDisclosure};

const record = (value:unknown): Record<string,unknown> | null => value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : null;
const text = (value:unknown): value is string => typeof value==='string' && value.trim().length>0;
const int = (value:unknown,min=0,max=Number.MAX_SAFE_INTEGER): value is number => typeof value==='number' && Number.isSafeInteger(value) && value>=min && value<=max;
const bool = (value:unknown): value is boolean => typeof value==='boolean';
const uuid = (value:unknown) => typeof value==='string' && /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value);
const iso = (value:unknown) => typeof value==='string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));

// Matches Backend common/utils/money.util.ts, including exceptional minor-unit
// scales. No assumption that every currency uses two digits.
const ZERO_MINOR=new Set(['BIF','CLP','DJF','GNF','JPY','KMF','KRW','PYG','RWF','UGX','VND','VUV','XAF','XOF','XPF']);
const THREE_MINOR=new Set(['BHD','JOD','KWD','OMR','TND']);
export function queueCurrencyDecimals(currency:string):number {
  return ZERO_MINOR.has(currency)?0:THREE_MINOR.has(currency)?3:2;
}
export function queueMinorToMajor(amount:number,currency:string):number {return amount/(10**queueCurrencyDecimals(currency));}
function matchesMajorAmount(major:unknown,minor:number,currency:string):boolean {
  if(typeof major!=='number'||!Number.isFinite(major)||major<=0)return false;
  const scaled=major*(10**queueCurrencyDecimals(currency));
  // JSON number is binary floating point; allow only tiny representational
  // imprecision, not an extra decimal or a changed minor unit.
  return Number.isSafeInteger(Math.round(scaled)) && Math.abs(scaled-minor)<1e-6;
}

function validTerms(value:unknown): boolean {
  const t=record(value);
  return Boolean(t && int(t.waitingDays,1) && int(t.retainOpensHoursBeforeExpiry,1) && int(t.retainClosesHoursBeforeExpiry,0) &&
    t.retainOpensHoursBeforeExpiry>t.retainClosesHoursBeforeExpiry && bool(t.cancellationVatWithheld) &&
    int(t.garmentDeductionPercent,0,100) && int(t.jumpDeductionPercent,0,100) && bool(t.deliveryRefundedInFull) &&
    int(t.paidPriorityPercent,0,100) && int(t.maxConsecutivePriorityPromotions,1) &&
    t.capturedBeforeActive===true && t.laneAndDatesNotGuaranteed===true &&
    t.paidJumpOptional===true && t.shopperCancellationProcessingFeeRefunded===false &&
    t.companyCausedPaymentRecoverySeparatePolicy===true);
}
function validLine(value:unknown,quoteLine:UnifiedCheckoutQuoteLine,currency:string): boolean {
  const l=record(value);
  return Boolean(l && l.lineId===quoteLine.lineId && text(l.brandId) && l.brandId===quoteLine.brandId && quoteLine.quantity===1 &&
    (l.brandName===null || text(l.brandName)) && (l.advisory==='CAPACITY_AVAILABLE_NOW'||l.advisory==='WAIT_EXPECTED') &&
    bool(l.protectedUpNext) && int(l.waitingCount) && bool(l.prioritySelected) && bool(l.priorityAvailable) &&
    int(l.jumpFeeMinor) && int(l.lineTotalMinor,1) && l.jumpFeeMinor<=l.lineTotalMinor &&
    l.prioritySelected===(l.jumpFeeMinor>0) && (!l.prioritySelected || l.priorityAvailable) && l.currency===currency &&
    int(quoteLine.lineTotalMinor,1) && quoteLine.lineTotalMinor===l.lineTotalMinor &&
    int(quoteLine.queueJumpFeeMinor) && quoteLine.queueJumpFeeMinor===l.jumpFeeMinor &&
    bool(quoteLine.prioritySelected) && quoteLine.prioritySelected===l.prioritySelected &&
    matchesMajorAmount(quoteLine.lineTotal,l.lineTotalMinor as number,currency));
}
export function parseCustomQueueDisclosure(quote: UnifiedCheckoutQuote | null, expectedCustomIds?:readonly string[], now=Date.now()): QueueDisclosureState {
  if (!quote) return {kind:'absent'};
  if (!Array.isArray(quote.items) || quote.items.some(line=>!line || !text(line.lineId)) ||
      typeof quote.currency!=='string' || !/^[A-Z]{3}$/.test(quote.currency)) return {kind:'invalid'};
  const customLines=quote.items.filter(line=>line.lineType==='CUSTOM_ORDER');
  const quotedIds=customLines.map(line=>line.lineId);
  if (new Set(quotedIds).size!==quotedIds.length ||
      (expectedCustomIds!==undefined && (
        expectedCustomIds.some(id=>!text(id)) || new Set(expectedCustomIds).size!==expectedCustomIds.length ||
        expectedCustomIds.length!==quotedIds.length || expectedCustomIds.some(id=>!quotedIds.includes(id))
      ))) return {kind:'invalid'};
  // Undefined is legacy compatibility only when actual bag/quote ids match.
  // Explicit null or any malformed server response is never a legacy offer.
  if (quote.customQueueDisclosure===undefined) return {kind:'absent'};
  const raw=record(quote.customQueueDisclosure);
  if (!customLines.length || !raw || !bool(raw.required)) return {kind:'invalid'};
  if (raw.status==='UNAVAILABLE' && raw.reason==='QUEUE_ADVISORY_UNAVAILABLE') return {kind:'unavailable',required:raw.required};
  if (raw.status!=='AVAILABLE'||raw.version!==CUSTOM_QUEUE_DISCLOSURE_VERSION||!uuid(raw.quoteId)||!text(raw.paymentPolicyVersion)||
      typeof raw.digest!=='string'||!/^[a-f\d]{64}$/i.test(raw.digest)||!iso(raw.quotedAt)||!iso(raw.expiresAt)||
      Date.parse(String(raw.expiresAt))<=now||Date.parse(String(raw.quotedAt))>=Date.parse(String(raw.expiresAt)) ||
      !iso(quote.expiresAt) || Date.parse(quote.expiresAt)<=now || Date.parse(String(raw.expiresAt))>Date.parse(quote.expiresAt)||
      !validTerms(raw.terms)||!Array.isArray(raw.lines)||raw.lines.length!==customLines.length) return {kind:'invalid'};
  const lines = raw.lines as unknown[];
  const unique = new Set(lines.map(line=>record(line)?.lineId));
  if (unique.size!==lines.length || customLines.some(line=>!lines.find(rawLine=>validLine(rawLine,line,quote.currency)))) return {kind:'invalid'};
  return {kind:'available',offer: raw as unknown as AvailableCustomQueueDisclosure};
}
export function customQueueAcceptanceKey(state:QueueDisclosureState,context:readonly unknown[]):string|null {
  if (state.kind!=='available') return null;
  const {quoteId,version,digest,paymentPolicyVersion}=state.offer;
  return JSON.stringify([context,quoteId,version,digest,paymentPolicyVersion]);
}
export function customQueueAcceptance(state:QueueDisclosureState,acceptedKey:string|null,currentKey:string|null):CustomQueueDisclosureAcceptance|undefined {
  if (state.kind!=='available'||!currentKey||acceptedKey!==currentKey) return;
  return {quoteId:state.offer.quoteId,version:state.offer.version,digest:state.offer.digest,accepted:true};
}
export function customQueueBlocksPayment(state:QueueDisclosureState, accepted:boolean):boolean {
  return state.kind==='invalid' || (state.kind==='unavailable' && state.required) || (state.kind==='available' && state.offer.required && !accepted);
}
