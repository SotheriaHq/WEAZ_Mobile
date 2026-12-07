
import { useCallback } from 'react';
import { router } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';
import { useAuth } from '@/src/auth/AuthContext';
import { useToast } from '@/src/toast/ToastContext';

interface UseAuthActionOptions {
    message?: string;
    nextPath?: string;
}

export function useAuthAction() {
    const { status } = useAuth();
    const toast = useToast();

    const requireAuth = useCallback(
        (action: () => void | Promise<void>, options?: UseAuthActionOptions) => {
            if (status !== 'authenticated') {
                const message = options?.message || 'Please sign in to continue';
                toast.info(message);

                setTimeout(() => {
                    drillDownPush({
                        pathname: '/login',
                        params: {
                            reason: 'auth_required',
                            next: options?.nextPath,
                        },
                    });
                }, 500);
                return;
            }

            action();
        },
        [status, toast]
    );

    return requireAuth;
}

export default useAuthAction;
