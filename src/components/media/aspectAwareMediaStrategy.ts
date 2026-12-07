export type ContainerAspectBucket =
  | 'ultra-tall'
  | 'tall'
  | 'standard-tall'
  | 'near-square-portrait'
  | 'square-ish'
  | 'near-square-landscape'
  | 'wide'
  | 'ultra-wide';

export type ImageAspectClass =
  | 'ultra-portrait'
  | 'portrait'
  | 'square'
  | 'landscape'
  | 'ultra-wide'
  | 'unknown';

export type AspectAwareMediaStrategy =
  | 'edge'
  | 'contain-blur'
  | 'letter-blur'
  | 'letter-soft'
  | 'letter-solid';

const EDGE_COVER_CROP_TOLERANCE = 0.28;

const isPositiveFinite = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

function coverCropFraction(imageAspect: number, containerAspect: number): number {
  return imageAspect >= containerAspect
    ? 1 - containerAspect / imageAspect // cropped on the left/right
    : 1 - imageAspect / containerAspect; // cropped on the top/bottom
}

export function getContainerAspectBucket(aspect: number): ContainerAspectBucket {
  if (!isPositiveFinite(aspect)) return 'square-ish';
  if (aspect < 0.45) return 'ultra-tall';
  if (aspect < 0.55) return 'tall';
  if (aspect < 0.65) return 'standard-tall';
  if (aspect < 0.85) return 'near-square-portrait';
  if (aspect < 1.15) return 'square-ish';
  if (aspect < 1.5) return 'near-square-landscape';
  if (aspect < 1.9) return 'wide';
  return 'ultra-wide';
}

export function getImageAspectClass(aspect: number | null | undefined): ImageAspectClass {
  if (!isPositiveFinite(aspect)) return 'unknown';
  if (aspect < 0.55) return 'ultra-portrait';
  if (aspect < 0.85) return 'portrait';
  if (aspect < 1.15) return 'square';
  if (aspect < 1.85) return 'landscape';
  return 'ultra-wide';
}

export function resolveMediaStrategy(params: {
  containerWidth: number;
  containerHeight: number;
  imageWidth?: number | null;
  imageHeight?: number | null;
  imageAspectRatio?: number | null;
  override?: AspectAwareMediaStrategy | null;
  allowCrop?: boolean;
}): AspectAwareMediaStrategy {
  if (params.override) return params.override;
  const allowCrop = params.allowCrop ?? true;

  const hasContainerDimensions =
    isPositiveFinite(params.containerWidth) && isPositiveFinite(params.containerHeight);
  const imageAspect = isPositiveFinite(params.imageAspectRatio)
    ? params.imageAspectRatio
    : isPositiveFinite(params.imageWidth) && isPositiveFinite(params.imageHeight)
      ? params.imageWidth / params.imageHeight
      : null;
  const imageClass = getImageAspectClass(imageAspect);

  if (imageClass === 'unknown' || imageAspect === null) {
    return 'letter-solid';
  }

  if (!hasContainerDimensions) {
    return allowCrop && (imageClass === 'ultra-portrait' || imageClass === 'portrait')
      ? 'edge'
      : 'letter-solid';
  }

  const containerAspect = params.containerWidth / params.containerHeight;
  const crop = coverCropFraction(imageAspect, containerAspect);

  if (allowCrop && crop <= EDGE_COVER_CROP_TOLERANCE) {
    return 'edge';
  }

  switch (imageClass) {
    case 'landscape':
    case 'ultra-wide':
      return 'letter-blur';
    case 'square':
      return 'letter-soft';
    case 'portrait':
    case 'ultra-portrait':
    default:
      return 'letter-solid';
  }
}
