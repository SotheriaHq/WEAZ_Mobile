export function getCatalogOwnerCardLayout(width:number) {
  const imageHeight = Math.round(width * 1.25);
  const footerHeight = 104;
  return {imageHeight,footerHeight,cardHeight:imageHeight+footerHeight};
}

export function getOwnerCatalogAvailabilityLabel({
  stock,customOrderEnabled,acceptsOrders,discountLabel,
}: {stock:number;customOrderEnabled?:boolean|null;acceptsOrders?:boolean|null;discountLabel?:string|null}): string {
  if(acceptsOrders === false) return '⏸️ Orders off';
  if(stock <= 0) return customOrderEnabled ? '📐 Custom' : '⚠️ Out';
  return discountLabel || '🛍️ In stock';
}
