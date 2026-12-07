import AsyncStorage from '@react-native-async-storage/async-storage';

const LEDGER_KEY = 'wiez.launch-link.ledger.v1';
const REPLAY_WINDOW_MS = 12 * 60 * 60 * 1000;
const RUNTIME_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

type LedgerEntry = { hash: string; at: number; runtimeId: string };

function hashUrl(url: string): string {
  let hash = 5381;
  for (let index = 0; index < url.length; index += 1) {
    hash = (hash * 33) ^ url.charCodeAt(index);
  }
  return `${(hash >>> 0).toString(36)}:${url.length}`;
}

async function readEntry(): Promise<LedgerEntry | null> {
  try {
    const raw = await AsyncStorage.getItem(LEDGER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LedgerEntry>;
    return typeof parsed.hash === 'string' && typeof parsed.at === 'number' && typeof parsed.runtimeId === 'string'
      ? (parsed as LedgerEntry)
      : null;
  } catch {
    return null;
  }
}

export async function isReplayedLaunchUrl(url: string | null | undefined): Promise<boolean> {
  if (!url) return false;
  const entry = await readEntry();
  if (!entry) return false;
  return (
    entry.hash === hashUrl(url) &&
    entry.runtimeId !== RUNTIME_ID &&
    Date.now() - entry.at < REPLAY_WINDOW_MS
  );
}

export async function markLaunchUrlHandled(url: string | null | undefined): Promise<void> {
  if (!url) return;
  try {
    const entry: LedgerEntry = { hash: hashUrl(url), at: Date.now(), runtimeId: RUNTIME_ID };
    await AsyncStorage.setItem(LEDGER_KEY, JSON.stringify(entry));
  } catch {
    // Losing the record only means a later replay is handled as a fresh link.
  }
}

export function isNonDestinationUrl(url: string): boolean {
  if (url.includes('expo-development-client')) return true;
  const rest = url.replace(/^[a-z][a-z0-9+.-]*:/i, '').replace(/^\/+/, '');
  return rest === '' || rest.startsWith('?') || rest.startsWith('#');
}

export async function claimFreshLaunchUrl(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  if (isNonDestinationUrl(url)) return url;
  if (await isReplayedLaunchUrl(url)) return null;
  await markLaunchUrlHandled(url);
  return url;
}
