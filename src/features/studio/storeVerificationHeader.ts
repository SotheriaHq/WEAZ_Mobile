const STORE_VERIFICATION_LABELS = new Map<string, string>([
  ['NOT_SUBMITTED', 'Not verified'], ['PENDING', 'Pending review'], ['IN_REVIEW', 'In review'],
  ['PHYSICAL_PENDING', 'Pending visit'], ['APPROVED', 'Verified'],
  ['ADDITIONAL_INFO_REQUESTED', 'Changes requested'], ['REJECTED', 'Rejected'], ['CANCELLED', 'Cancelled'],
]);

export type StudioStoreVerification = { scope: string; status: string | null };

export function normalizeStoreVerificationStatus(status: unknown): string | null {
  return typeof status === 'string' && STORE_VERIFICATION_LABELS.has(status) ? status : null;
}

export function getStoreVerificationHeader(state: StudioStoreVerification | null, scope: string) {
  const status = state?.scope === scope ? normalizeStoreVerificationStatus(state.status) : null;
  const label = status ? STORE_VERIFICATION_LABELS.get(status) ?? 'Verification' : 'Verification';
  return {
    label,
    accessibilityLabel: status ? `Brand verification: ${label}. View details` : 'View brand verification',
    verified: status === 'APPROVED',
    active: Boolean(status && status !== 'NOT_SUBMITTED' && status !== 'CANCELLED'),
  };
}
