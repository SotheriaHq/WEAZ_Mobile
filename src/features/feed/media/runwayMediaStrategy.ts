import {
  getImageAspectClass,
  type AspectAwareMediaStrategy,
  type ImageAspectClass,
} from '@/src/components/media/aspectAwareMediaStrategy';


export const RUNWAY_FILL_MAX_ASPECT = 0.72;

export const RUNWAY_SAFE_COVER_CROP_TOLERANCE = 0.12;

export const RUNWAY_MAX_FILL_CROP = 0.45;

type RunwayMediaStrategyInput = {
  viewportWidth?: number | null;
  viewportHeight?: number | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  imageAspectRatio?: number | null;
};

export type RunwayMediaStrategyResult = {
  strategy: AspectAwareMediaStrategy;
  imageAspectRatio: number | null;
  imageClass: ImageAspectClass;
  coverCropFraction: number | null;
};

const isPositiveFinite = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

export function getCoverCropFraction(imageAspect: number, viewportAspect: number): number {
  if (!isPositiveFinite(imageAspect) || !isPositiveFinite(viewportAspect)) return 1;
  return imageAspect >= viewportAspect
    ? 1 - viewportAspect / imageAspect
    : 1 - imageAspect / viewportAspect;
}

export function shouldRunwayMediaFill(aspect: number | null | undefined): boolean {
  return isPositiveFinite(aspect) && aspect < RUNWAY_FILL_MAX_ASPECT;
}

export function resolveRunwayMediaStrategy({
  viewportWidth,
  viewportHeight,
  imageWidth,
  imageHeight,
  imageAspectRatio,
}: RunwayMediaStrategyInput): RunwayMediaStrategyResult {
  const resolvedAspect = isPositiveFinite(imageAspectRatio)
    ? imageAspectRatio
    : isPositiveFinite(imageWidth) && isPositiveFinite(imageHeight)
      ? imageWidth / imageHeight
      : null;
  const imageClass = getImageAspectClass(resolvedAspect);

  if (resolvedAspect === null || imageClass === 'unknown') {
    return {
      strategy: 'letter-solid',
      imageAspectRatio: null,
      imageClass: 'unknown',
      coverCropFraction: null,
    };
  }

  const fillsByShape = shouldRunwayMediaFill(resolvedAspect);
  const hasViewport = isPositiveFinite(viewportWidth) && isPositiveFinite(viewportHeight);

  if (!hasViewport) {
    return {
      strategy: fillsByShape ? 'edge' : 'letter-solid',
      imageAspectRatio: resolvedAspect,
      imageClass,
      coverCropFraction: null,
    };
  }

  const viewportAspect = viewportWidth / viewportHeight;
  const crop = getCoverCropFraction(resolvedAspect, viewportAspect);
  const fills =
    crop <= RUNWAY_SAFE_COVER_CROP_TOLERANCE || (fillsByShape && crop <= RUNWAY_MAX_FILL_CROP);

  return {
    strategy: fills ? 'edge' : 'letter-solid',
    imageAspectRatio: resolvedAspect,
    imageClass,
    coverCropFraction: crop,
  };
}
