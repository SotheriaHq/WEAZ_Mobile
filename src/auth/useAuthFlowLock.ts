import { useCallback, useMemo, useSyncExternalStore } from 'react';

import {
  getActiveAuthAction,
  isAuthFlowBusy,
  runExclusiveAuthAction,
  subscribeToAuthFlowLock,
  type AuthActionName,
} from '@/src/auth/authFlowLock';

export function useAuthFlowLock() {
  const action = useSyncExternalStore(
    subscribeToAuthFlowLock,
    getActiveAuthAction,
    getActiveAuthAction,
  );

  const run = useCallback(
    (name: AuthActionName, work: () => Promise<void>) =>
      runExclusiveAuthAction(name, work),
    [],
  );

  const guard = useCallback(
    <Args extends unknown[]>(fn: (...args: Args) => void) =>
      (...args: Args) => {
        if (isAuthFlowBusy()) return;
        fn(...args);
      },
    [],
  );

  return useMemo(
    () => ({ action, busy: action !== null, run, guard }),
    [action, run, guard],
  );
}
