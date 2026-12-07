import AsyncStorage from '@react-native-async-storage/async-storage';

export const DESIGN_DRAFT_SESSION_STORAGE_PREFIX = 'wiez.private.designDraftSession.';
const KEY_PREFIX = DESIGN_DRAFT_SESSION_STORAGE_PREFIX;

function storageKey(ownerUserId: string, designId: string) {
  return `${KEY_PREFIX}${ownerUserId}.${designId}`;
}

export async function readDraftSessionToken(
  ownerUserId?: string | null,
  designId?: string | null,
): Promise<string | undefined> {
  if (!ownerUserId || !designId) return undefined;
  try {
    const value = await AsyncStorage.getItem(storageKey(ownerUserId, designId));
    return value?.trim() || undefined;
  } catch {
    return undefined;
  }
}

export async function writeDraftSessionToken(
  ownerUserId: string | null | undefined,
  designId: string | null | undefined,
  sessionToken: string | null | undefined,
): Promise<void> {
  if (!ownerUserId || !designId) return;
  try {
    if (!sessionToken) {
      await AsyncStorage.removeItem(storageKey(ownerUserId, designId));
      return;
    }
    await AsyncStorage.setItem(storageKey(ownerUserId, designId), sessionToken);
  } catch {
    // Non-fatal: the editor still works, it just cannot resume its session.
  }
}

export async function clearDraftSessionToken(
  ownerUserId?: string | null,
  designId?: string | null,
): Promise<void> {
  await writeDraftSessionToken(ownerUserId, designId, null);
}
