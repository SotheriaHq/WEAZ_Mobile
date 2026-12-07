import { AppState } from 'react-native';

import { setPrefetchPaused } from '@/src/prefetch/prefetchBudget';

let appStateBridgeInstalled = false;

export function installPrefetchAppStateBridge(): () => void {
  if (appStateBridgeInstalled) return () => undefined;
  appStateBridgeInstalled = true;

  setPrefetchPaused(AppState.currentState !== 'active');
  const subscription = AppState.addEventListener('change', (state) => {
    setPrefetchPaused(state !== 'active');
  });

  return () => {
    subscription.remove();
    appStateBridgeInstalled = false;
  };
}
