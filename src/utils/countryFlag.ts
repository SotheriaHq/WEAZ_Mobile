
const REGIONAL_INDICATOR_A = 0x1f1e6;
const LETTER_A = 'A'.charCodeAt(0);
const LETTER_Z = 'Z'.charCodeAt(0);

export function flagEmojiFromIso2(iso2: string | null | undefined): string {
  const code = String(iso2 ?? '').trim().toUpperCase();
  if (code.length !== 2) return '';

  let flag = '';
  for (const character of code) {
    const charCode = character.charCodeAt(0);
    if (charCode < LETTER_A || charCode > LETTER_Z) return '';
    flag += String.fromCodePoint(REGIONAL_INDICATOR_A + (charCode - LETTER_A));
  }
  return flag;
}

export function countryFlag(
  option: { flag?: string | null; iso2?: string | null; code?: string | null } | null | undefined,
): string {
  const stored = String(option?.flag ?? '').trim();
  if (stored) return stored;
  return flagEmojiFromIso2(option?.iso2 ?? option?.code);
}
