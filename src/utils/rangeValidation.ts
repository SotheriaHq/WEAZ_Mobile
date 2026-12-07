
export type RangeFieldError = {
  min: string | null;
  max: string | null;
  summary: string | null;
};

const NO_ERROR: RangeFieldError = { min: null, max: null, summary: null };

function parse(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export type RangeValidationOptions = {
  label: string;
  unit?: string;
  requireStrictlyGreater?: boolean;
};

export function getRangeError(
  min: string | number | null | undefined,
  max: string | number | null | undefined,
  options: RangeValidationOptions,
): RangeFieldError {
  const minValue = parse(min);
  const maxValue = parse(max);
  if (minValue === null || maxValue === null) return NO_ERROR;

  const { label, unit, requireStrictlyGreater = false } = options;
  const suffix = unit ? ` ${unit}` : '';

  if (requireStrictlyGreater ? maxValue <= minValue : maxValue < minValue) {
    const comparison = requireStrictlyGreater ? 'higher than' : 'at least';
    const summary = `Maximum ${label} must be ${comparison} the minimum (${minValue}${suffix}).`;
    return {
      min: `Cannot be above the maximum (${maxValue}${suffix}).`,
      max: `Cannot be below the minimum (${minValue}${suffix}).`,
      summary,
    };
  }

  return NO_ERROR;
}

export function isRangeValid(
  min: string | number | null | undefined,
  max: string | number | null | undefined,
  options: RangeValidationOptions,
): boolean {
  return getRangeError(min, max, options).summary === null;
}
