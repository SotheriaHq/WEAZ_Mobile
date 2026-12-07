
export const CLIP_EMOJI = String.fromCodePoint(0x1f4ce);

export const CLIP_LABEL = 'Clip';
export const CLIPPED_LABEL = 'Clipped';
export const UNCLIP_LABEL = 'Unclip';
export const CLIPS_TAB_LABEL = 'Clips';

export const CLIP_ADDED_TOAST = 'Clipped.';
export const CLIP_REMOVED_TOAST = 'Unclipped.';
export const CLIP_ERROR_TOAST = 'Unable to update your clips.';

export const clipActionLabel = (clipped: boolean): string =>
  clipped ? CLIPPED_LABEL : CLIP_LABEL;
export const clipActionHint = (clipped: boolean): string =>
  clipped ? UNCLIP_LABEL : CLIP_LABEL;
export const clipAccessibilityLabel = (clipped: boolean): string =>
  clipped ? 'Remove from your clips' : 'Clip this';
