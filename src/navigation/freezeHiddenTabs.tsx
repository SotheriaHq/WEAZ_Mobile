import type React from 'react';
import { useIsFocused } from 'expo-router';

import { DeferredThemeScope } from '@/src/theme/ThemeProvider';

type TabLayoutArgs = {
  children: React.ReactElement;
};

function ThemeDeferredWhileHidden({ children }: { children: React.ReactElement }) {
  const focused = useIsFocused();
  return <DeferredThemeScope deferred={!focused}>{children}</DeferredThemeScope>;
}

export function freezeHiddenTabLayout({ children }: TabLayoutArgs) {
  return <ThemeDeferredWhileHidden>{children}</ThemeDeferredWhileHidden>;
}
