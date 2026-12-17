/** Preserve SVG gradient references and opacity, but neutralize fixed and resolved hex paints. */
export function toMonochromePaint(color: string | undefined): string | undefined {
  if (!color || !/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(color)) return color;
  const red = parseInt(color.slice(1, 3), 16);
  const green = parseInt(color.slice(3, 5), 16);
  const blue = parseInt(color.slice(5, 7), 16);
  const gray = Math.round(0.2126 * red + 0.7152 * green + 0.0722 * blue).toString(16).padStart(2, '0');
  return `#${gray.repeat(3)}${color.slice(7)}`;
}
