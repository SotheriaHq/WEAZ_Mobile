import { useIsRestoring } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { perfEnabled, perfNote } from '@/src/perf/wiezPerf';

const now: () => number = (() => {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  if (perf && typeof perf.now === 'function') return () => perf.now!();
  return () => Date.now();
})();

export function CacheRestoreProbe() {
  const isRestoring = useIsRestoring();
  const startedAtRef = useRef<number | null>(null);
  const reportedRef = useRef(false);

  useEffect(() => {
    if (!perfEnabled() || reportedRef.current) return;

    if (isRestoring) {
      if (startedAtRef.current === null) {
        startedAtRef.current = now();
        perfNote('BOOT', 'cache_restore_began');
      }
      return;
    }

    reportedRef.current = true;
    const startedAt = startedAtRef.current;
    perfNote(
      'BOOT',
      'cache_restore_finished',
      startedAt === null
        ? 'alreadyRestoredBeforeFirstRender'
        : `${(now() - startedAt).toFixed(1)}ms`,
    );
  }, [isRestoring]);

  return null;
}
