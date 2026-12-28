type ComposerRouteParam = string | string[] | undefined;

export type ComposerEntryParams = {
  blank?: ComposerRouteParam;
  autoOpenPickerSource?: ComposerRouteParam;
};

const firstValue = (value: ComposerRouteParam) => (Array.isArray(value) ? value[0] : value);

/**
 * Whether the user chose to start a new design, so an empty composer is
 * expected and must stay open.
 */
export function isBlankComposerStart(params: ComposerEntryParams) {
  const blank = firstValue(params.blank);
  return blank === '1' || blank === 'true' || !!firstValue(params.autoOpenPickerSource);
}

/**
 * Applied as the auto-opened picker launches, so it opens exactly once.
 *
 * Both keys go in one update. Clearing `autoOpenPickerSource` alone erases the
 * only record that this is a new design: the empty composer then redirects to
 * the catalogue, and losing focus cancels the picker that was about to open.
 */
export const AUTO_OPEN_CONSUMED_PARAMS = {
  autoOpenPickerSource: undefined,
  blank: '1',
} as const;

export function trackAndroidGalleryReturn({
  subscribe,
  schedule,
  setWaiting,
}: {
  subscribe: (listener: (state: string) => void) => () => void;
  schedule: (callback: () => void) => () => void;
  setWaiting: (waiting: boolean) => void;
}) {
  let active = true;
  let wasAway = false;
  let shown = false;
  let cancelDelay: (() => void) | undefined;
  const clear = () => {
    cancelDelay?.();
    cancelDelay = undefined;
    if (!shown) return;
    shown = false;
    setWaiting(false);
  };
  const unsubscribe = subscribe((state) => {
    if (!active) return;
    if (state === 'background') {
      clear();
      wasAway = true;
    } else if (state === 'active' && wasAway) {
      wasAway = false;
      cancelDelay = schedule(() => {
        cancelDelay = undefined;
        if (!active || wasAway) return;
        shown = true;
        setWaiting(true);
      });
    }
  });
  return (notify = true) => {
    if (!active) return;
    active = false;
    unsubscribe();
    if (notify) clear();
    else cancelDelay?.();
  };
}
