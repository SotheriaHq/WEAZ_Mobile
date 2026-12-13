import React from 'react';
import { Redirect } from 'expo-router';

import { useAuthSession } from '@/src/auth/AuthContext';
import { SIGNED_OUT_SAFE_HREF } from '@/src/navigation/authBackExit';

export function SignedInScreenGuard({ children }: { children: React.ReactNode }) {
  const { status, sessionSettled, userId } = useAuthSession();
  if (status === 'unauthenticated') {
    return <Redirect href={SIGNED_OUT_SAFE_HREF} />;
  }
  if (status !== 'authenticated' || !sessionSettled) return null;
  if (!userId) return <Redirect href={SIGNED_OUT_SAFE_HREF} />;
  return <React.Fragment key={userId}>{children}</React.Fragment>;
}

export function withSignedInScreen<P extends object>(Screen: React.ComponentType<P>) {
  function SignedInScreen(props: P) {
    return (
      <SignedInScreenGuard>
        <Screen {...props} />
      </SignedInScreenGuard>
    );
  }
  SignedInScreen.displayName = `withSignedInScreen(${Screen.displayName ?? Screen.name ?? 'Screen'})`;
  return SignedInScreen;
}
