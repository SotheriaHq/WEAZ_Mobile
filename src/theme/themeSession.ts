import type { ThemePreference } from '@/src/types/theme';

export function createThemeSession() {
  let scope: string | null | undefined;
  let sequence = 0;
  let version = 0;
  let pending = false;
  let sourceSettled = false;
  let unconfirmedTheme: ThemePreference | null = null;
  let readVersion = 0;
  let queue = Promise.resolve();

  return {
    adopt(nextScope: string | null, theme: ThemePreference, paint: (theme: ThemePreference) => void, settled = true) {
      if (scope !== nextScope) {
        scope = nextScope;
        sequence += 1;
        version = 0;
        pending = false;
        unconfirmedTheme = null;
        sourceSettled = settled;
        queue = Promise.resolve();
        paint(theme);
      } else if (!sourceSettled && settled) {
        sourceSettled = true;
        if (version === 0) paint(theme);
      }
    },

    save(
      expectedScope: string,
      theme: ThemePreference,
      stillCurrent: () => boolean,
      write: () => Promise<ThemePreference>,
      paint: (theme: ThemePreference) => void,
      failed: (error: unknown) => void,
    ) {
      if (scope !== expectedScope || !stillCurrent()) return Promise.resolve();
      const expectedSequence = sequence;
      const currentVersion = ++version;
      const active = () => scope === expectedScope && sequence === expectedSequence && stillCurrent();
      pending = true;
      unconfirmedTheme = theme;

      queue = queue.then(async () => {
        if (!active() || version !== currentVersion) return;
        try {
          const saved = await write();
          if (active() && version === currentVersion) {
            unconfirmedTheme = null;
            if (saved !== theme) paint(saved);
          }
        } catch (error) {
          if (active() && version === currentVersion) failed(error);
        } finally {
          if (active() && version === currentVersion) pending = false;
        }
      });
      return queue;
    },

    async refresh(
      expectedScope: string,
      stillCurrent: () => boolean,
      read: () => Promise<ThemePreference>,
      paint: (theme: ThemePreference) => void,
    ) {
      if (scope !== expectedScope || pending || !stillCurrent()) return;
      const expectedSequence = sequence;
      const currentVersion = version;
      const currentRead = ++readVersion;
      try {
        const saved = await read();
        if (scope === expectedScope && sequence === expectedSequence && !pending &&
            version === currentVersion && readVersion === currentRead && stillCurrent()) {
          // A lost or failed write must not cause the current session to repaint stale data.
          if (unconfirmedTheme !== null && saved !== unconfirmedTheme) return;
          unconfirmedTheme = null;
          sourceSettled = true;
          paint(saved);
        }
      } catch {
        // A foreground refresh is best effort; don't repaint on network failure.
      }
    },
  };
}

