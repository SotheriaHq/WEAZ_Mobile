type ComposerRouteParam = string | string[] | undefined;

export type ComposerEntryParams = {
  blank?: ComposerRouteParam;
  autoOpenPickerSource?: ComposerRouteParam;
};

const firstValue = (value: ComposerRouteParam) => (Array.isArray(value) ? value[0] : value);

export function isBlankComposerStart(params: ComposerEntryParams) {
  const blank = firstValue(params.blank);
  return blank === '1' || blank === 'true' || !!firstValue(params.autoOpenPickerSource);
}

export const AUTO_OPEN_CONSUMED_PARAMS = {
  autoOpenPickerSource: undefined,
  blank: '1',
} as const;
