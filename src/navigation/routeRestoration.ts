import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

/**
 * Where the person was when the app went to the background.
 *
 * Android kills backgrounded apps under memory pressure — on the SIT test phone
 * it happened every single time the person switched to Gmail — and a revived
 * app cold-starts on the Runway. Every other app on the phone puts you back
 * where you were; this is the app-level half of that contract (the other half,
 * state inside a screen, belongs to each screen).
 */
export const ROUTE_SNAPSHOT_KEY = 'wiez.route-snapshot.v1';

/**
 * Past this, a launch is a new visit rather than a return to an interrupted
 * one, and starting at home is the expected behaviour.
 */
export const ROUTE_RESTORE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type RouteSnapshot = { href: string; userId: string | null; savedAt: number; build?: string | null; environment: string; brandId: string | null };

/**
 * The build that wrote a snapshot. A route saved by one build only means
 * something to the same build: an update can rename, move or remove a screen,
 * and restoring a path the new build does not have lands on "This screen
 * doesn't exist" (reported right after installing an update).
 *
 * Preview APKs all ship as versionCode 1 / 1.0.0, so the version alone cannot
 * tell two builds apart; CI stamps the commit into EXPO_PUBLIC_BUILD_SHA.
 * `process.env.EXPO_PUBLIC_*` is only inlined when read with a literal key.
 */
export function currentBuildId(): string {
  const version =
    (Constants as { nativeApplicationVersion?: string | null }).nativeApplicationVersion ??
    Constants.expoConfig?.version ??
    'unknown';
  const sha = process.env.EXPO_PUBLIC_BUILD_SHA || 'local';
  return `${version}+${sha}`;
}

const NEVER_RESTORE: RegExp[] = [
  /^\/$/, // where a cold start lands anyway
  /^\/index$/, // the same Runway root, as the island's tab jump reports it
  /^\/oauthredirect/, // a spent Google callback
  /^\/(verify-email|reset-password|login|signup|forgot-password)(\/|$)/, // auth and single-use tokens
  /^\/(checkout|payment)(\/|$)/, // never drop someone back into a charge in flight
  /^\/modal(\/|$)/,
  /^\/\+not-found/,
  /^\/_sitemap/,
];

/** Query keys that must never be written to storage. */
const SENSITIVE_PARAM = /token|code|secret|password|reference|otp|^next$|^returnTo$|^redirect(?:Url)?$/i;

/** A fresh account/workspace can only resume snapshotting after a safe coarse route. */
export function isSafeSnapshotScopeRoot(pathname:string,params:Record<string,string|string[]|undefined>):boolean {
  return /^(?:\/|\/(?:index|market|catalog|me|inbox|settings|studio))$/.test(pathname) && Object.values(params).every(value=>value==null || value==='');
}

/** Validate the raw stored route before any router normalization. */
export function isSafeRestorableHref(href:unknown):href is string {
  // eslint-disable-next-line no-control-regex
  if(typeof href!=='string'||!href.startsWith('/')||href.startsWith('//')||href.length>4096||/[\\\s\x00-\x1f\x7f#]/.test(href)) return false;
  const queryAt=href.indexOf('?'); const pathname=queryAt<0?href:href.slice(0,queryAt);
  if(NEVER_RESTORE.some(pattern=>pattern.test(pathname)))return false;
  try {
    const parts=pathname.split('/').map(part=>decodeURIComponent(part));
    // eslint-disable-next-line no-control-regex
    if(parts.some(decoded=>decoded==='.'||decoded==='..'||/[\/\\\s\x00-\x1f\x7f]/.test(decoded)))return false;
    if(NEVER_RESTORE.some(pattern=>pattern.test(parts.join('/'))))return false;
    if(queryAt>=0&&href.slice(queryAt+1).split('&').some(part=>SENSITIVE_PARAM.test(decodeURIComponent(part.split('=')[0].replace(/\+/g,' ')))))return false;
    return true;
  }catch{return false;}
}


export function buildRestorableHref(
  pathname: string | null | undefined,
  params: Record<string, string | string[] | undefined>,
): string | null {
  if (!pathname || !isSafeRestorableHref(pathname)) {
    return null;
  }

  // Dynamic segments (`/orders/[orderId]`) are already in the pathname; repeating
  // them as query params would only produce a different-looking URL.
  const segments = new Set(
    pathname
      .split('/')
      .filter(Boolean)
      .map((segment) => {
        try {
          return decodeURIComponent(segment);
        } catch {
          return segment;
        }
      }),
  );

  const query = Object.entries(params)
    .flatMap(([key, raw]) => {
      const value = Array.isArray(raw) ? raw[0] : raw;
      if (value == null || value === '' || segments.has(String(value)) || SENSITIVE_PARAM.test(key)) {
        return [];
      }
      return [`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`];
    })
    .join('&');

  const href=query ? `${pathname}?${query}` : pathname;
  return isSafeRestorableHref(href)?href:null;
}

// FIFO so a logout/account change's clear cannot be overtaken by an old
// in-flight background write, nor delete a subsequent new-account snapshot.
let snapshotQueue:Promise<unknown>=Promise.resolve();
function enqueueSnapshot<T>(task:()=>Promise<T>):Promise<T>{
  const operation=snapshotQueue.then(task,task);
  snapshotQueue=operation.catch(()=>undefined);
  return operation;
}
function validSnapshotScope(snapshot:Partial<RouteSnapshot>):boolean {
  return (snapshot.userId===null || (typeof snapshot.userId==='string'&&!!snapshot.userId.trim())) &&
    (snapshot.brandId===null || (typeof snapshot.brandId==='string'&&!!snapshot.brandId.trim())) &&
    typeof snapshot.environment==='string'&&!!snapshot.environment.trim();
}
export async function saveRouteSnapshot(snapshot: RouteSnapshot): Promise<void> {
  if(!isSafeRestorableHref(snapshot.href)||!validSnapshotScope(snapshot)||!Number.isFinite(snapshot.savedAt)||snapshot.savedAt<=0||snapshot.savedAt>Date.now())return;
  try { await enqueueSnapshot(()=>AsyncStorage.setItem(ROUTE_SNAPSHOT_KEY,JSON.stringify(snapshot))); } catch { /* best effort */ }
}
export async function clearRouteSnapshot(): Promise<void> {
  try { await enqueueSnapshot(()=>AsyncStorage.removeItem(ROUTE_SNAPSHOT_KEY)); } catch { /* best effort */ }
}

/**
 * Read AND delete. Consuming it before navigating means a screen that crashes
 * on restore cannot trap the app in a restore → crash → restore loop.
 */
export async function takeRouteSnapshot(build: string = currentBuildId()): Promise<RouteSnapshot | null> {
  try {
    const raw=await enqueueSnapshot(async()=>{const saved=await AsyncStorage.getItem(ROUTE_SNAPSHOT_KEY);if(saved)await AsyncStorage.removeItem(ROUTE_SNAPSHOT_KEY);return saved;});
    if(!raw)return null;
    const parsed = JSON.parse(raw) as Partial<RouteSnapshot>;
    if (!isSafeRestorableHref(parsed.href)||typeof parsed.savedAt!=='number'||!Number.isFinite(parsed.savedAt)||parsed.savedAt<=0||parsed.savedAt>Date.now()||!validSnapshotScope(parsed))return null;
    // Written by another build (or one that predates this check): its route
    // may not exist here. Starting at home is always valid.
    if (parsed.build!==build||typeof parsed.environment!=='string'||(parsed.brandId!==null&&typeof parsed.brandId!=='string'))return null;
    return {
      href: parsed.href,
      savedAt: parsed.savedAt,
      userId: typeof parsed.userId === 'string' ? parsed.userId : null,
      build: parsed.build,
      environment: parsed.environment,
      brandId: parsed.brandId,
    };
  } catch {
    return null;
  }
}
