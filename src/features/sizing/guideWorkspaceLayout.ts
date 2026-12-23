export function guidePanelHeight(available: number, expanded: boolean) {
  const safe = Math.max(0, Number.isFinite(available) ? available : 0);
  // Even an expanded sheet leaves at least 48% of the usable height for the figure.
  // The controls become independently scrollable instead of consuming that stage.
  const minimum = Math.min(230, safe * 0.40);
  const maximum = safe * (expanded ? 0.52 : 0.43);
  return Math.min(maximum, Math.max(minimum, safe * (expanded ? 0.50 : 0.38)));
}

export function guideUsesCompactScroll(available: number, width: number, fontScale: number) {
  return available < 575 || width < 350 || fontScale > 1.15;
}

export function guideUsesStageCaption(available: number, fontScale: number) {
  return available >= 440 && fontScale <= 1.4;
}

export function guideRegionsPointMatches(point: { label: string; key: string; categoryLabel: string; summary: string }, query: string) {
  return [point.label, point.key.replace(/_/g, ' '), point.categoryLabel, point.summary].join(' ').toLowerCase().includes(query.trim().toLowerCase());
}
