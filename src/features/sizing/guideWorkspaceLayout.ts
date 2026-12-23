export function guidePanelHeight(available: number, expanded: boolean) {
  const safe = Math.max(0, Number.isFinite(available) ? available : 0);
  const minimum = Math.min(230, safe * 0.44);
  const maximum = Math.max(0, safe - Math.min(165, safe * 0.34));
  return Math.min(maximum, Math.max(minimum, safe * (expanded ? 0.46 : 0.38)));
}

export function guideRegionsPointMatches(point: { label: string; key: string; categoryLabel: string; summary: string }, query: string) {
  return [point.label, point.key.replace(/_/g, ' '), point.categoryLabel, point.summary].join(' ').toLowerCase().includes(query.trim().toLowerCase());
}
