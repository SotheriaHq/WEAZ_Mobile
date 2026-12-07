
import { getMediaUrlExpiryMs, getMediaUrlIdentity, hasMediaUrlSignature, isUsableMediaUrl } from '../utils/mediaUrlPolicy';

export const getSignedUrlIdentity = (value: string): string | null => {
  if (!/^https?:\/\//i.test(value) || !hasMediaUrlSignature(value)) return null;
  return getMediaUrlIdentity(value);
};

export const isEquivalentSignedUrl = (previous: string, next: string, now = Date.now()): boolean => {
  const identity = getSignedUrlIdentity(previous);
  if (!identity || identity !== getSignedUrlIdentity(next)) return false;
  if (!isUsableMediaUrl(previous, now, 0)) return false;
  const expiry = getMediaUrlExpiryMs(previous);
  const margin = /[?&]sig=/.test(previous) ? 30_000 : 60 * 60 * 1000;
  return expiry === null || expiry - now > margin;
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  (Object.getPrototypeOf(value) === Object.prototype ||
    Object.getPrototypeOf(value) === null);

export const replaceEqualDeepPreservingSignedUrls = <T>(
  previous: unknown,
  next: T,
): T => {
  if (previous === (next as unknown)) return previous as T;

  if (typeof previous === 'string' && typeof next === 'string') {
    return (isEquivalentSignedUrl(previous, next) ? previous : next) as T;
  }

  if (Array.isArray(previous) && Array.isArray(next)) {
    if (previous.length !== next.length) {
      return next.map((item, index) =>
        replaceEqualDeepPreservingSignedUrls(previous[index], item),
      ) as T;
    }
    let unchanged = true;
    const merged = next.map((item, index) => {
      const value = replaceEqualDeepPreservingSignedUrls(previous[index], item);
      if (value !== previous[index]) unchanged = false;
      return value;
    });
    return (unchanged ? previous : merged) as T;
  }

  if (isPlainObject(previous) && isPlainObject(next)) {
    const nextKeys = Object.keys(next);
    const sameShape = Object.keys(previous).length === nextKeys.length;
    const merged: Record<string, unknown> = {};
    const signatureOnlyKeys: string[] = [];
    let unchanged = sameShape;
    let substantiveChange = !sameShape;

    for (const key of nextKeys) {
      const previousValue = previous[key];
      const nextValue = next[key];

      if (
        typeof previousValue === 'string' &&
        typeof nextValue === 'string' &&
        previousValue !== nextValue &&
        isEquivalentSignedUrl(previousValue, nextValue)
      ) {
        merged[key] = previousValue;
        signatureOnlyKeys.push(key);
        continue;
      }

      const value = replaceEqualDeepPreservingSignedUrls(previousValue, nextValue);
      merged[key] = value;
      if (value !== previousValue) {
        unchanged = false;
        substantiveChange = true;
      }
    }

    if (substantiveChange) {
      for (const key of signatureOnlyKeys) {
        merged[key] = next[key];
        unchanged = false;
      }
    }

    return (unchanged ? previous : merged) as T;
  }

  return next;
};
