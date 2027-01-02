import { useLayoutEffect, useMemo, useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
type Ticket = { receipt: object; phase: 'drag' | 'released'; time: number };

/** Discrete Android native touch fence, never observes per-frame onScroll.
 * Android RN 0.85 emits post-touch momentum completion after stable frames.
 * Reject old completion while a newer finger is down; a zero-velocity release
 * exactly on a page can settle immediately without counting the later event.
 */
export function useAndroidRunwayNativeDrag({ enabled, receipt, pageHeight, begin, settle, abandon }: {
  enabled: boolean; receipt: object; pageHeight: number;
  begin: () => boolean; settle: (offset: number) => boolean; abandon: () => void;
}) {
  const ticket = useRef<Ticket | null>(null);
  const latest = useRef({ enabled, receipt, pageHeight, begin, settle, abandon });
  latest.current = { enabled, receipt, pageHeight, begin, settle, abandon };
  useLayoutEffect(() => {
    if (!enabled && ticket.current?.receipt === receipt) latest.current.abandon();
    ticket.current = null;
  }, [enabled, receipt]);
  useLayoutEffect(() => () => { ticket.current = null; }, []);
  return useMemo(() => {
    const live = (event: ScrollEvent, phase: Ticket['phase']) => {
      const current = ticket.current;
      return latest.current.enabled && current?.receipt === latest.current.receipt && current.phase === phase &&
        (!(event.timeStamp > 0) || event.timeStamp >= current.time) ? current : null;
    };
    const commit = (event: ScrollEvent, final = false) => {
      const offset = event.nativeEvent.contentOffset.y;
      const size = latest.current.pageHeight;
      if (!Number.isFinite(offset) || !(size > 0) || Math.abs(offset - Math.round(offset / size) * size) > 1) {
        if (final) { ticket.current = null; latest.current.abandon(); }
        return;
      }
      const receiptAtCommit = ticket.current?.receipt;
      ticket.current = null;
      if (!latest.current.settle(offset) && latest.current.receipt === receiptAtCommit)
        latest.current.abandon();
    };
    return { enabled,
      beginDrag(event: ScrollEvent) {
        const previous = ticket.current;
        ticket.current = null; // newer finger down retires any older completion, even on denial
        const captured = latest.current.receipt;
        if (!latest.current.enabled) return;
        if (latest.current.begin() && latest.current.receipt === captured)
          ticket.current = { receipt: captured, phase: 'drag', time: event.timeStamp || 0 };
        else if (previous?.receipt === captured && latest.current.receipt === captured)
          latest.current.abandon();
      },
      endDrag(event: ScrollEvent) {
        const current = live(event, 'drag');
        if (!current) return;
        ticket.current = { ...current, phase: 'released', time: event.timeStamp || current.time };
        const velocity = event.nativeEvent.velocity?.y;
        // RN also emits post-touch momentum end. If a stationary exact page has
        // no animation, the immediate commit is idempotent with that event.
        if (typeof velocity === 'number' && Math.abs(velocity) <= 0.05) commit(event);
      },
      momentumEnd(event: ScrollEvent) {
        if (live(event, 'released')) commit(event, true);
      },
    };
  }, [enabled]);
}
