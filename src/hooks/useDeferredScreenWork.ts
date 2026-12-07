import { useEffect, useState } from 'react';

export function useDeferredScreenWork(enabled = true) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setReady(false);
      return undefined;
    }

    let opened = false;
    const open = () => {
      if (opened) return;
      opened = true;
      setReady(true);
    };

    const frame = requestAnimationFrame(open);
    const failOpen = setTimeout(open, 48);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(failOpen);
    };
  }, [enabled]);

  return ready;
}
