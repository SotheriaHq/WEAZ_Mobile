/**
 * Payout amount rules, shared by the Finance screen and its request sheet.
 *
 * The server enforces the same minimum and the balance ceiling; these checks
 * only stop a brand from sending a request that is bound to be refused.
 */
export const PAYOUT_MINIMUM_NGN = 5000;

const QUICK_AMOUNTS = [5000, 25000, 50000, 100000];

/** Quick picks that fit inside the available balance, smallest first. */
export function quickPayoutAmounts(available: number): number[] {
  return QUICK_AMOUNTS.filter((amount) => amount <= available);
}

/** Reads a typed amount: digits and one decimal point, commas ignored. */
export function parsePayoutAmount(text: string): number | null {
  const cleaned = text.replace(/[,\s₦]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/** Why an amount can't be requested, or null when it can. */
export function payoutAmountError(
  amount: number | null,
  available: number,
  format: (value: number) => string,
): string | null {
  if (amount === null || amount <= 0) return 'Enter an amount to pay out.';
  if (amount < PAYOUT_MINIMUM_NGN) return `The minimum payout is ${format(PAYOUT_MINIMUM_NGN)}.`;
  if (amount > available) return `You can pay out up to ${format(available)}.`;
  return null;
}
