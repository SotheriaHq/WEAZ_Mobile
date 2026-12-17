/** Preserve SVG gradient references and opacity, but neutralize fixed and resolved hex paints. */
export function toMonochromePaint(color: string | undefined): string | undefined {
  if (!color || !/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(color)) return color;
  const red = parseInt(color.slice(1, 3), 16);
  const green = parseInt(color.slice(3, 5), 16);
  const blue = parseInt(color.slice(5, 7), 16);
  const gray = Math.round(0.2126 * red + 0.7152 * green + 0.0722 * blue).toString(16).padStart(2, '0');
  return `#${gray.repeat(3)}${color.slice(7)}`;
}

/** Lighten existing gradients without changing silhouette, variants or opacity. */
export function toOnBrandPaint(color: string | undefined): string | undefined {
  if (!color || !/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(color)) return color;
  const channels = [1, 3, 5].map((i) =>
    Math.round(204 + 0.2 * parseInt(color.slice(i, i + 2), 16)).toString(16).padStart(2, '0'),
  );
  return `#${channels.join('')}${color.slice(7)}`;
}
