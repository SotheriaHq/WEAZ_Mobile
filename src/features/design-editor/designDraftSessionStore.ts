import AsyncStorage from '@react-native-async-storage/async-storage';

// Legacy keys are still swept by session cleanup. Editing credentials stay in this process.
export const DESIGN_DRAFT_SESSION_STORAGE_PREFIX = 'wiez.private.designDraftSession.';
const tokens = new Map<string, string>();
const keyFor = (ownerId: string, designId: string) => `${DESIGN_DRAFT_SESSION_STORAGE_PREFIX}${ownerId}.${designId}`;

export async function readDraftSessionToken(ownerId?: string | null, designId?: string | null) {
  if (!ownerId || !designId) return undefined;
  const key = keyFor(ownerId, designId);
  void AsyncStorage.removeItem(key).catch(() => undefined);
  return tokens.get(key);
}

export async function writeDraftSessionToken(
  ownerId: string | null | undefined,
  designId: string | null | undefined,
  token: string | null | undefined,
) {
  if (!ownerId || !designId) return;
  const key = keyFor(ownerId, designId);
  if (token) tokens.set(key, token);
  else tokens.delete(key);
}

export async function clearDraftSessionToken(ownerId?: string | null, designId?: string | null) {
  await writeDraftSessionToken(ownerId, designId, null);
}

export function clearDesignDraftSessionTokens() {
  tokens.clear();
}
