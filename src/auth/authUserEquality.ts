
export const AUTH_USER_COMPARE_MAX_DEPTH = 4;

export function isEquivalentAuthValue(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (depth >= AUTH_USER_COMPARE_MAX_DEPTH) return false;
  if (a === null || b === null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;

  const aIsArray = Array.isArray(a);
  if (aIsArray !== Array.isArray(b)) return false;
  if (aIsArray) {
    const left = a as unknown[];
    const right = b as unknown[];
    if (left.length !== right.length) return false;
    return left.every((item, index) => isEquivalentAuthValue(item, right[index], depth + 1));
  }

  if (Object.getPrototypeOf(a) !== Object.prototype) return false;
  if (Object.getPrototypeOf(b) !== Object.prototype) return false;

  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(right, key) &&
      isEquivalentAuthValue(left[key], right[key], depth + 1),
  );
}

export function isEquivalentAuthUser<T>(a: T | null, b: T | null): boolean {
  return isEquivalentAuthValue(a, b, 0);
}
