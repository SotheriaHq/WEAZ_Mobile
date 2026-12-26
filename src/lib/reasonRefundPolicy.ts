import { LEGAL_PAGE_VERSION } from '@/src/legal/legalVersion';
import type { ReasonRefundPolicy } from '@/src/api/CustomOrderQueueApi';

const amount = (value: unknown): value is string => typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value);
const causes = ['SHOPPER_VOLUNTARY','BRAND_CANCELLATION','ORDINARY_DISPUTE','STATUTORY_REMEDY','JUMP_NOT_APPLIED','CAPTURE_NOT_FULFILLED'];
export function isReasonRefundPolicyValid(policy: ReasonRefundPolicy | undefined): policy is ReasonRefundPolicy {
  return !!policy && policy.version === LEGAL_PAGE_VERSION && causes.includes(policy.cause) &&
    ['NONE','BRAND','ARU'].includes(policy.processingFeePayer) &&
    ['VERIFIED','REQUIRES_RECONCILIATION'].includes(policy.verificationStatus) &&
    /^[A-Z]{3}$/.test(policy.currency) && Number.isSafeInteger(policy.quoteRevision) &&
    [policy.principalAmount,policy.processingFeeReimbursement,policy.totalRefundAmount].every(value => amount(value) && !value.startsWith('-')) &&
    (!policy.brandImpact || [policy.brandImpact.currentAvailable,policy.brandImpact.projectedAvailable,policy.brandImpact.currentDebt,policy.brandImpact.projectedDebt].every(amount)) &&
    typeof policy.policyNotice === 'string' && policy.policyNotice.trim().length > 0;
}
export function canConfirmReasonRefund(policy: ReasonRefundPolicy | undefined, revision: number, brandImpactRequired = false): boolean {
  if (policy === undefined) return true; // Existing quotes retain their accepted legacy snapshot.
  if (!isReasonRefundPolicyValid(policy) || policy.quoteRevision !== revision || policy.verificationStatus !== 'VERIFIED' || policy.actionable !== true) return false;
  if (brandImpactRequired || policy.cause === 'BRAND_CANCELLATION') {
    const impact = policy.brandImpact;
    if (!impact || ![impact.currentAvailable, impact.projectedAvailable, impact.currentDebt, impact.projectedDebt].every(amount)) return false;
  }
  return true;
}
export function reasonRefundRows(policy: ReasonRefundPolicy) {
  return [
    ['Eligible order principal', policy.principalAmount],
    ['Processing fee reimbursement', policy.processingFeeReimbursement],
    ['Total refund amount', policy.totalRefundAmount],
  ];
}
export const refundFeePayerLabel = (payer: ReasonRefundPolicy['processingFeePayer']) => ({ NONE: 'No fee reimbursement', BRAND: 'Brand', ARU: 'ARU' }[payer]);
