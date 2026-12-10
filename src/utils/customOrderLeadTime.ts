const CUSTOM_ORDER_LEAD_TIME_MAX_DAYS: Record<string, number> = {
  '1-2': 2,
  '2-4': 4,
  '4-7': 7,
  '7-14': 7,
  '14-21': 7,
  '21-30': 7,
  '30-plus': 7,
};

export const getCustomOrderLeadTimeMaxDays = (value?: string | null): number | null =>
  CUSTOM_ORDER_LEAD_TIME_MAX_DAYS[String(value ?? '').trim()] ?? null;

export const readCustomOrderLeadTime = (policies: unknown): string | null => {
  if (!policies || typeof policies !== 'object') return null;
  const rules = (policies as { shippingRules?: unknown }).shippingRules;
  if (!rules || typeof rules !== 'object') return null;
  const settings = (rules as { customOrderSettings?: unknown }).customOrderSettings;
  if (!settings || typeof settings !== 'object') return null;
  const leadTime = (settings as { leadTime?: unknown }).leadTime;
  return typeof leadTime === 'string' && leadTime.trim() ? leadTime.trim() : null;
};

export const productionLeadCapMessage = (cap: number, leadTime: string | null): string =>
  `Production time cannot exceed your store's custom-order lead time${leadTime ? ` of ${leadTime} days` : ''}. Use ${cap} ${cap === 1 ? 'day' : 'days'} or fewer.`;
