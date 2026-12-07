export function isSafeMobileNavigationPath(path: unknown): path is string {
  if (typeof path !== 'string' || path.length === 0 || path.length > 16384 || /[\u0000-\u001f\u007f]/.test(path)) return false;
  try {
    return !decodeURIComponent(path).includes('\u0000');
  } catch {
    return false;
  }
}
