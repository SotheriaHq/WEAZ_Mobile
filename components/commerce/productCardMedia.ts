export type MediaDimensions = {width:number;height:number};

function usableDimensions(width: unknown, height: unknown): width is number {
  return typeof width === 'number' && Number.isFinite(width) && width > 0
    && typeof height === 'number' && Number.isFinite(height) && height > 0;
}

export function productMediaDimensions(width: unknown, height: unknown): MediaDimensions | null {
  return usableDimensions(width,height) ? {width, height:height as number} : null;
}

export function resolveProductCardMediaHeight(width:number, fallbackHeight:number, dimensions:MediaDimensions|null): number {
  if (!dimensions || !Number.isFinite(width) || width <= 0) return fallbackHeight;
  const naturalHeight=width * dimensions.height / dimensions.width;
  return Math.round(Math.max(Math.min(width, 56), Math.min(width*2.2, naturalHeight)));
}
