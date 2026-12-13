import React from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';

import { SignedInScreenGuard } from '@/src/auth/SignedInScreenGuard';
import { DesignEditorProvider } from '@/src/features/design-editor/DesignEditorProvider';

export default function CreateDesignFlowLayout() {
  const params = useLocalSearchParams<{ designId?: string; handoffToken?: string; recoveryTaskId?: string }>();
  const designId = typeof params.designId === 'string' && params.designId.length > 0 ? params.designId : undefined;
  const handoffToken = typeof params.handoffToken === 'string' && params.handoffToken.length > 0 ? params.handoffToken : undefined;
  const recoveryTaskId = typeof params.recoveryTaskId === 'string' && params.recoveryTaskId.length > 0
    ? params.recoveryTaskId
    : undefined;

  return (
    <SignedInScreenGuard>
      <DesignEditorProvider
        designId={designId}
        assetHandoffToken={handoffToken}
        recoveryTaskId={recoveryTaskId}
      >
        {/* 150ms fade, not the 300ms stack default — see RootStack in app/_layout.tsx. */}
        <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="composer" />
          <Stack.Screen name="preview" />
        </Stack>
      </DesignEditorProvider>
    </SignedInScreenGuard>
  );
}
