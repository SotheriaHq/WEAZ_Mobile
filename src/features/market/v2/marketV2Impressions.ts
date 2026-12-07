export const MARKET_V2_IMPRESSION_MIN_MS = 500;
const SEEN_LIMIT = 2000;

export type MarketV2ImpressionCard = {
  key: string;
  position: number;
};

export type MarketV2Impression = {
  rowKey: string;
  card: MarketV2ImpressionCard;
  visibleMs: number;
};

export class MarketV2ImpressionTracker {
  private readonly rows = new Map<string, number>();
  private readonly cards = new Map<string, Map<string, { since: number; card: MarketV2ImpressionCard }>>();
  private readonly seen = new Set<string>();
  private epoch: string | null = null;

  constructor(
    private readonly onImpression: (impression: MarketV2Impression) => void,
    private readonly now: () => number,
  ) {}

  setEpoch(epoch: string | null) {
    if (epoch === this.epoch) return;
    this.epoch = epoch;
    this.seen.clear();
  }

  setRowVisible(rowKey: string, visible: boolean) {
    if (!visible) {
      this.rows.delete(rowKey);
      return;
    }
    if (!this.rows.has(rowKey)) this.rows.set(rowKey, this.now());
    this.emit(rowKey);
  }

  setRowCards(rowKey: string, cards: ReadonlyArray<MarketV2ImpressionCard>) {
    const previous = this.cards.get(rowKey) ?? new Map();
    const next = new Map<string, { since: number; card: MarketV2ImpressionCard }>();
    const at = this.now();
    for (const card of cards) next.set(card.key, previous.get(card.key) ?? { since: at, card });
    if (next.size) this.cards.set(rowKey, next);
    else this.cards.delete(rowKey);
    this.emit(rowKey);
  }

  forgetRows() {
    this.rows.clear();
    this.cards.clear();
  }

  private emit(rowKey: string) {
    const rowSince = this.rows.get(rowKey);
    const cards = this.cards.get(rowKey);
    if (rowSince === undefined || !cards) return;
    const at = this.now();
    for (const { since, card } of cards.values()) {
      const id = `${rowKey}:${card.key}`;
      if (this.seen.has(id)) continue;
      if (this.seen.size >= SEEN_LIMIT) this.seen.clear();
      this.seen.add(id);
      this.onImpression({
        rowKey,
        card,
        visibleMs: Math.max(0, Math.round(at - Math.max(rowSince, since))) + MARKET_V2_IMPRESSION_MIN_MS,
      });
    }
  }
}
