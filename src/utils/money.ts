
const CURRENCY_SYMBOLS: Record<string, string> = {
  NGN: '₦',
  USD: '$',
  GBP: '£',
  EUR: '€',
  GHS: 'GH₵',
  KES: 'KSh ',
  ZAR: 'R ',
  CAD: 'CA$',
  AUD: 'A$',
};

export const DEFAULT_CURRENCY = 'NGN';

export function currencySymbol(currency: string = DEFAULT_CURRENCY): string {
  const code = String(currency || DEFAULT_CURRENCY).toUpperCase();
  return CURRENCY_SYMBOLS[code] ?? `${code} `;
}

export type FormatMoneyOptions = {
  withDecimals?: boolean;
};

export function formatMoney(
  amount: number | string | null | undefined,
  currency: string = DEFAULT_CURRENCY,
  options?: FormatMoneyOptions,
): string | null {
  const value = typeof amount === 'string' ? Number(amount) : amount;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;

  const fractionDigits = options?.withDecimals ? 2 : 0;
  const rounded = options?.withDecimals ? value : Math.round(value);

  const formatted = rounded.toLocaleString('en-NG', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });

  return `${currencySymbol(currency)}${formatted}`;
}

export function formatMoneyOr(
  amount: number | string | null | undefined,
  fallback: string,
  currency: string = DEFAULT_CURRENCY,
  options?: FormatMoneyOptions,
): string {
  return formatMoney(amount, currency, options) ?? fallback;
}

export function formatMoneyRange(
  min: number | null | undefined,
  max: number | null | undefined,
  currency: string = DEFAULT_CURRENCY,
): string | null {
  const low = formatMoney(min, currency);
  const high = formatMoney(max, currency);

  if (low && high) return low === high ? low : `${low} – ${high}`;
  if (low) return `From ${low}`;
  if (high) return `Up to ${high}`;
  return null;
}
