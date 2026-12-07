
export const BRAND_ASSET_SIZES = {
  mark: { width: 512, height: 512 },
  wordmark: { width: 720, height: 272 },
  wordmarkSlogan: { width: 720, height: 319 },
  loaderMark: { width: 192, height: 192 },
} as const;

export const BRAND_ASPECT = {
  mark: 512 / 512,
  wordmark: 720 / 272,
  wordmarkSlogan: 720 / 319,
  loaderMark: 192 / 192,
} as const;
