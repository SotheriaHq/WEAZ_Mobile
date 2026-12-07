import { clearMobileMarketSignalQueue } from '@/src/services/marketSignals';
import { clearDeviceId } from '@/src/utils/deviceId';

import { analyticsPermitted, loadConsent, subscribeConsent } from './consent';

const forgetAnalyticsData = () => {
  void clearMobileMarketSignalQueue();
  void clearDeviceId();
};

let started = false;

export function startConsentEffects() {
  if (started) return;
  started = true;
  void loadConsent().then(() => {
    let previous = analyticsPermitted();
    if (!previous) forgetAnalyticsData();
    subscribeConsent(() => {
      const next = analyticsPermitted();
      if (previous && !next) forgetAnalyticsData();
      previous = next;
    });
  });
}
