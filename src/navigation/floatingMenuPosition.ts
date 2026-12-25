/** Android measureInWindow may be relative to the content window, while
 * statusBarTranslucent Modal uses screen coordinates. Conservatively clear
 * both possible anchor rectangles. Prefer below, otherwise open fully above.
 * A truly small viewport gets an inline scrolling menu on the roomier side. */
export function resolveClearTriggerMenuPosition(args:{
  anchorY:number; anchorHeight:number; menuHeight:number; viewportHeight:number; topInset:number; bottomInset:number;
}):{top:number;maxHeight:number} {
  const {anchorY,anchorHeight,menuHeight,viewportHeight,topInset,bottomInset}=args;
  const gap=8;
  const below=anchorY+anchorHeight+topInset+gap;
  const maxBottom=viewportHeight-bottomInset-gap;
  const minTop=topInset+gap;
  const lowerRoom=Math.max(0,maxBottom-below);
  const upperRoom=Math.max(0,anchorY-gap-minTop);
  if (lowerRoom>=menuHeight) return {top:below,maxHeight:lowerRoom};
  if (upperRoom>=menuHeight) return {top:anchorY-menuHeight-gap,maxHeight:upperRoom};
  return lowerRoom>=upperRoom ? {top:below,maxHeight:lowerRoom} : {top:minTop,maxHeight:upperRoom};
}
