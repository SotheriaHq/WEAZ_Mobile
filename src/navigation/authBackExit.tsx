import React, { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';
import { router, useNavigation, type Href } from 'expo-router';

export const SIGNED_OUT_SAFE_HREF = '/' as Href;

export type AuthBackDecision = 'pop-auth-stack' | 'exit-to-public';

export function resolveAuthBackDecision(authStackIndex: number | undefined): AuthBackDecision {
  return typeof authStackIndex === 'number' && authStackIndex > 0 ? 'pop-auth-stack' : 'exit-to-public';
}

export function leaveAuthFlowToPublicScreen() {
  router.dismissTo(SIGNED_OUT_SAFE_HREF);
}

function AuthBackExitLayer({ children }: { children: React.ReactElement }) {
  const navigation = useNavigation();

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      if (resolveAuthBackDecision(navigation.getState()?.index) === 'pop-auth-stack') return false;
      leaveAuthFlowToPublicScreen();
      return true;
    });

    return () => subscription.remove();
  }, [navigation]);

  return children;
}

export function authBackExitLayout({ children }: { children: React.ReactElement }) {
  return <AuthBackExitLayer>{children}</AuthBackExitLayer>;
}
