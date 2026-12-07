import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'wiez.profile.sizeCategory.v1';

let cached: string | null = null;
let loaded = false;
const listeners = new Set<(value: string | null) => void>();

async function load(): Promise<string | null> {
  if (loaded) return cached;
  try {
    cached = await AsyncStorage.getItem(STORAGE_KEY);
  } catch {
    cached = null;
  }
  loaded = true;
  return cached;
}

export async function setProfileSizeCategory(category: string | null): Promise<void> {
  cached = category;
  loaded = true;
  listeners.forEach((listener) => listener(category));
  try {
    if (category) await AsyncStorage.setItem(STORAGE_KEY, category);
    else await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // A display preference is not worth surfacing a failure for; it simply
    // falls back to the first available category next launch.
  }
}

export function useProfileSizeCategory(): {
  category: string | null;
  ready: boolean;
  setCategory: (next: string | null) => void;
} {
  const [category, setCategoryState] = useState<string | null>(cached);
  const [ready, setReady] = useState(loaded);

  useEffect(() => {
    let active = true;
    void load().then((value) => {
      if (!active) return;
      setCategoryState(value);
      setReady(true);
    });

    const listener = (value: string | null) => setCategoryState(value);
    listeners.add(listener);
    return () => {
      active = false;
      listeners.delete(listener);
    };
  }, []);

  const setCategory = useCallback((next: string | null) => {
    void setProfileSizeCategory(next);
  }, []);

  return { category, ready, setCategory };
}

export function resolveDisplayCategory(
  preferred: string | null,
  available: Array<{ category: string }>,
): string | null {
  if (available.length === 0) return null;
  if (preferred && available.some((entry) => entry.category === preferred)) {
    return preferred;
  }
  return available[0].category;
}
