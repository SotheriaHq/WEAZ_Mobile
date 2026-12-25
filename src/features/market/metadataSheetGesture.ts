export type MetadataDragSurface = 'handle' | 'body';
export type MetadataDragDecision = 'wait' | 'claim' | 'fail';

export function classifyMetadataDrag(
  surface: MetadataDragSurface,
  expanded: boolean,
  startOffset: number,
  dx: number,
  dy: number,
): MetadataDragDecision {
  'worklet';
  if (surface === 'body' && (!expanded || startOffset > 1)) return 'fail';

  const sideways = Math.abs(dx);
  const vertical = Math.abs(dy);
  if (sideways >= 9 && sideways >= vertical) return 'fail';
  if (vertical < 9 || vertical <= sideways * 1.2) return 'wait';

  return (expanded ? dy > 0 : dy < 0) ? 'claim' : 'fail';
}

export function metadataSnapTarget(
  expanded: boolean,
  translationY: number,
  velocityY: number,
  travel: number,
): boolean {
  'worklet';
  const direction = expanded ? 1 : -1;
  const distance = translationY * direction;
  const speed = velocityY * direction;
  const distanceThreshold = Math.min(64, Math.max(28, travel * 0.28));
  const fling = distance >= 16 && speed >= 470;
  return fling || (distance >= distanceThreshold && speed > -470) ? !expanded : expanded;
}

export function metadataSheetTranslation(progress: number, collapsedHeight:number, expandedHeight:number): number {
  'worklet';
  const travel=Math.max(0, expandedHeight-collapsedHeight);
  return (1-Math.min(1,Math.max(0,progress)))*travel;
}
