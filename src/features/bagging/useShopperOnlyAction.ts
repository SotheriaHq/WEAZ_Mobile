import { useCallback } from 'react';

import { useAuth } from '@/src/auth/AuthContext';
import { hasActiveBrandMembership } from '@/src/auth/brandAccess';
import { useToast } from '@/src/toast/ToastContext';

export function useShopperOnlyAction() {
  const { user } = useAuth();
  const toast = useToast();
  const isBrandAccount = hasActiveBrandMembership(user);

  const refuseIfBrand = useCallback(
    (action = 'shop') => {
      if (!isBrandAccount) return false;
      toast.info(`Brand accounts sell on ARU — ${action} is a personal account feature.`);
      return true;
    },
    [isBrandAccount, toast],
  );

  return { isBrandAccount, refuseIfBrand };
}

export default useShopperOnlyAction;
