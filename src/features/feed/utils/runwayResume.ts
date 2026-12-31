// This store records only public collection identity/title, never media URLs,
// file IDs, viewer state, commerce eligibility, tokens, or pagination cursors.
export type RunwayResumeRow = { collectionId: string; title: string };
export type RunwayResume = { anchorCollectionId: string; rows: RunwayResumeRow[] };
type ResumeItem = { collectionId: string; collectionTitle?: string };
const validId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const title = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 120) : '';
export function projectRunwayResume(items: readonly ResumeItem[], anchor: string | null | undefined): RunwayResume | null {
  const found = items.findIndex(item => item.collectionId === anchor);
  const center = found >= 0 ? found : 0;
  const rows: RunwayResumeRow[] = [];
  for (const item of items.slice(Math.max(0, center - 5), center + 6)) {
    if (validId(item.collectionId) && !rows.some(row => row.collectionId === item.collectionId))
      rows.push({ collectionId: item.collectionId, title: title(item.collectionTitle) });
  }
  const anchorCollectionId = rows.find(row => row.collectionId === anchor)?.collectionId ?? rows[0]?.collectionId;
  return anchorCollectionId ? { anchorCollectionId, rows } : null;
}
export function parseRunwayResume(value: unknown): RunwayResume | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Partial<RunwayResume>;
  if (!validId(input.anchorCollectionId) || !Array.isArray(input.rows) || input.rows.length > 11 ||
      !input.rows.every(row => row && validId(row.collectionId) && typeof row.title === 'string' && row.title.length <= 120) ||
      !input.rows.some(row => row.collectionId === input.anchorCollectionId)) return null;
  return projectRunwayResume(input.rows.map(row => ({ collectionId: row.collectionId, collectionTitle: row.title })), input.anchorCollectionId);
}
// Fresh feed is authoritative. An absent anchor could be ranked off this page,
// not deleted; never replay stale rows or make an additional privileged fetch.
export function resolveRunwayResumeIndex(items: readonly ResumeItem[], resume: RunwayResume | null): number {
  if (!resume) return 0;
  const exact = items.findIndex(item => item.collectionId === resume.anchorCollectionId);
  if (exact >= 0) return exact;
  const center = resume.rows.findIndex(row => row.collectionId === resume.anchorCollectionId);
  const ranked = [...resume.rows].map((row, index) => ({ row, distance: Math.abs(index - center), index }))
    .sort((a, b) => a.distance - b.distance || a.index - b.index);
  for (const { row } of ranked) {
    const index = items.findIndex(item => item.collectionId === row.collectionId);
    if (index >= 0) return index;
  }
  return 0;
}

// One synchronous JS fence for discrete start/settle/correction callbacks.
// No per-frame observer or JS scroll listener. A receipt identifies the actual
// painted list rows, owning request scope and geometry, not just its tab name.
export type RunwayListReceipt = {
  scope: object; key: string; rows: readonly ResumeItem[]; height: number; serial: number;
};
type RunwayCorrection = { scope: object; rows: readonly ResumeItem[]; anchor: string; index: number; gestureSerial: number };
export function createRunwaySettleFence(initialRestore = false) {
  let suppressRestorationAnalytics = initialRestore;
  let current: RunwayListReceipt | null = null;
  let gestureSerial = 0;
  const currentList = (receipt: RunwayListReceipt, live: boolean, painted: boolean, rows: readonly ResumeItem[]) =>
    current === receipt && live && painted && receipt.rows === rows;
  return {
    activate(receipt: RunwayListReceipt) { current = receipt; },
    deactivate(receipt: RunwayListReceipt) { if (current === receipt) current = null; },
    currentList,
    suppressRestoration() { suppressRestorationAnalytics = true; },
    clearRestoration() { suppressRestorationAnalytics = false; },
    mayScheduleSettledWork() { return !suppressRestorationAnalytics; },
    begin(receipt: RunwayListReceipt, live: boolean, painted: boolean, rows: readonly ResumeItem[]) {
      if (!currentList(receipt, live, painted, rows)) return false;
      gestureSerial += 1;
      return true;
    },
    settle(receipt: RunwayListReceipt, live: boolean, painted: boolean, rows: readonly ResumeItem[], realGesture: boolean) {
      if (!currentList(receipt, live, painted, rows)) return false;
      gestureSerial += 1;
      if (realGesture) suppressRestorationAnalytics = false;
      return true;
    },
    correction(scope: object, rows: readonly ResumeItem[], index: number): RunwayCorrection | null {
      const anchor = rows[index]?.collectionId;
      return anchor ? { scope, rows, anchor, index, gestureSerial } : null;
    },
    canCorrect(ticket: RunwayCorrection, receipt: RunwayListReceipt, live: boolean, painted: boolean,
      rows: readonly ResumeItem[], index: number, gestureActive: boolean) {
      return currentList(receipt, live, painted, rows) && !gestureActive &&
        ticket.scope === receipt.scope && ticket.rows === rows && ticket.gestureSerial === gestureSerial &&
        ticket.index === index && rows[index]?.collectionId === ticket.anchor;
    },
  };
}
export type RunwaySettleFence = ReturnType<typeof createRunwaySettleFence>;
export type RunwayCorrectionTicket = NonNullable<ReturnType<RunwaySettleFence['correction']>>;
