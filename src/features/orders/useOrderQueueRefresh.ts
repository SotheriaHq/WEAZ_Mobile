import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

export function useOrderQueueRefresh(refresh: () => void, enabled: boolean, resourceKey?: string) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const focusedOnce = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    if (focusedOnce.current) refreshRef.current();
    focusedOnce.current = true;
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active' && previous !== 'active') refreshRef.current();
      previous = next;
    });
    return () => subscription.remove();
  }, [enabled, resourceKey]));
}
