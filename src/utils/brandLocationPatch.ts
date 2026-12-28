export type BrandLocationFields = {
  brandCountry?: string | null;
  brandState?: string | null;
  brandCity?: string | null;
};

const clean = (value: unknown): string | null =>
  typeof value === 'string' ? value.trim() || null : null;

const comparable = (value?: string | null): string =>
  (clean(value) ?? '').toLowerCase().replace(/\s+/g, ' ');

/** A canonical location response owns the whole country/state/city tuple,
 * even when some fields are cleared; legacy aliases are a whole-source fallback.
 */
export function resolveBrandLocationTuple(source: Record<string, unknown>): {
  brandCountry: string | null;
  brandState: string | null;
  brandCity: string | null;
} {
  const canonical = ['country', 'state', 'city'].some((field) =>
    Object.prototype.hasOwnProperty.call(source, field),
  );
  return {
    brandCountry: clean(canonical ? source.country : source.brandCountry),
    brandState: clean(canonical ? source.state : source.brandState),
    brandCity: clean(canonical ? source.city : source.brandCity),
  };
}

/** Only deliberate location edits are written; a changed parent explicitly
 * sends the current descendants, including nulls when cleared.
 */
export function buildBrandLocationPatch(
  form: BrandLocationFields,
  baseline: BrandLocationFields,
): BrandLocationFields {
  const changed = (field: keyof BrandLocationFields) =>
    comparable(form[field]) !== comparable(baseline[field]);
  const countryChanged = changed('brandCountry');
  const stateChanged = changed('brandState');
  const cityChanged = changed('brandCity');
  return {
    ...(countryChanged ? { brandCountry: clean(form.brandCountry) } : {}),
    ...(countryChanged || stateChanged ? { brandState: clean(form.brandState) } : {}),
    ...(countryChanged || stateChanged || cityChanged ? { brandCity: clean(form.brandCity) } : {}),
  };
}

export function selectBrandCountry(
  current: string,
  next: string,
): { brandCountry: string; brandState: string; brandCity: string } | null {
  return comparable(current) === comparable(next) ? null : {
    brandCountry: next,
    brandState: '',
    brandCity: '',
  };
}

export function selectBrandState(
  current: string,
  next: string,
): { brandState: string; brandCity: string } | null {
  return comparable(current) === comparable(next) ? null : {
    brandState: next,
    brandCity: '',
  };
}
