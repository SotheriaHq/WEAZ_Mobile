import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  getExampleNumber,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';
import examples from 'libphonenumber-js/examples.mobile.json';

import { COUNTRY_NAMES_BY_ISO2 } from '@/src/utils/countryNames';
import { flagEmojiFromIso2 } from '@/src/utils/countryFlag';


export interface PhoneCountry {
  iso2: CountryCode;
  name: string;
  callingCode: string;
  flag: string;
}

const countryName = (iso2: string): string => COUNTRY_NAMES_BY_ISO2[iso2] ?? iso2;

const PRIORITY_ISO2: CountryCode[] = ['NG', 'GH', 'KE', 'ZA', 'GB', 'US'];

export const PHONE_COUNTRIES: PhoneCountry[] = (() => {
  const all: PhoneCountry[] = getCountries().map((iso2) => ({
    iso2,
    name: countryName(iso2),
    callingCode: String(getCountryCallingCode(iso2)),
    flag: flagEmojiFromIso2(iso2),
  }));

  const priority = PRIORITY_ISO2.map((iso2) =>
    all.find((entry) => entry.iso2 === iso2),
  ).filter((entry): entry is PhoneCountry => Boolean(entry));

  const rest = all
    .filter((entry) => !PRIORITY_ISO2.includes(entry.iso2))
    .sort((a, b) => a.name.localeCompare(b.name));

  return [...priority, ...rest];
})();

const PHONE_COUNTRY_BY_ISO2 = new Map<string, PhoneCountry>(
  PHONE_COUNTRIES.map((entry) => [entry.iso2, entry]),
);

export const getPhoneCountry = (iso2?: string): PhoneCountry | undefined =>
  iso2 ? PHONE_COUNTRY_BY_ISO2.get(iso2.toUpperCase()) : undefined;

export const getDialCode = (iso2?: string): string => {
  const country = getPhoneCountry(iso2);
  return country ? `+${country.callingCode}` : '';
};

const COUNTRY_INITIALS_MAP: Record<string, string> = {
  NG: 'NGN',
  US: 'USA',
  GB: 'GBR',
  EU: 'EUR',
  GH: 'GHA',
  KE: 'KEN',
  ZA: 'ZAF',
  CA: 'CAN',
  DE: 'DEU',
  FR: 'FRA',
  IT: 'ITA',
  ES: 'ESP',
  NL: 'NLD',
  BE: 'BEL',
  AT: 'AUT',
  CH: 'CHE',
  SE: 'SWE',
  NO: 'NOR',
  DK: 'DNK',
  IE: 'IRL',
  PT: 'PRT',
  PL: 'POL',
  AE: 'ARE',
  SA: 'SAU',
  EG: 'EGY',
  RW: 'RWA',
  TZ: 'TZA',
  UG: 'UGA',
  ET: 'ETH',
  CM: 'CMR',
  SN: 'SEN',
  CI: 'CIV',
  IN: 'IND',
  CN: 'CHN',
  JP: 'JPN',
  AU: 'AUS',
  NZ: 'NZL',
  BR: 'BRA',
  MX: 'MEX',
  TR: 'TUR',
  RU: 'RUS',
  KR: 'KOR',
  SG: 'SGP',
  MY: 'MYS',
  TH: 'THA',
  ID: 'IDN',
  PH: 'PHL',
  VN: 'VNM',
  PK: 'PAK',
  BD: 'BGD',
  AR: 'ARG',
  CL: 'CHL',
  CO: 'COL',
  PE: 'PER',
};

export const getCountryInitials = (iso2?: string): string => {
  if (!iso2) return '';
  const upper = iso2.toUpperCase();
  return COUNTRY_INITIALS_MAP[upper] ?? upper;
};

const NORMALIZED_NAME_TO_ISO2 = new Map<string, CountryCode>(
  PHONE_COUNTRIES.map((entry) => [normalizeCountryName(entry.name), entry.iso2]),
);

function normalizeCountryName(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    // Strip combining marks (the accent half of a decomposed character).
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .toLowerCase();
}

export const iso2ForCountryName = (
  countryName?: string | null,
): CountryCode | undefined => {
  const normalized = normalizeCountryName(countryName ?? '');
  if (!normalized) return undefined;
  return NORMALIZED_NAME_TO_ISO2.get(normalized);
};

export const getExampleNationalNumber = (iso2: CountryCode): string => {
  try {
    const example = getExampleNumber(iso2, examples);
    return example ? example.formatNational().replace(/^0/, '') : '';
  } catch {
    return '';
  }
};

export interface PhoneCompleteness {
  isValid: boolean;
  isEmpty: boolean;
  e164: string | null;
  error: string | null;
}

export const checkPhoneCompleteness = (
  nationalNumber: string,
  iso2: CountryCode,
): PhoneCompleteness => {
  const digits = String(nationalNumber ?? '').replace(/\D/g, '');
  if (!digits) {
    return { isValid: false, isEmpty: true, e164: null, error: null };
  }

  const trimmed = digits.replace(/^0+/, '');
  if (!trimmed) {
    return {
      isValid: false,
      isEmpty: false,
      e164: null,
      error: 'Enter your phone number',
    };
  }

  const country = getPhoneCountry(iso2);
  const parsed = parsePhoneNumberFromString(
    `+${country?.callingCode ?? ''}${trimmed}`,
  );

  if (parsed?.isValid()) {
    return {
      isValid: true,
      isEmpty: false,
      e164: parsed.format('E.164'),
      error: null,
    };
  }

  const example = getExampleNationalNumber(iso2);
  const expectedDigits = example.replace(/\D/g, '').length;
  const name = country?.name ?? iso2;

  if (expectedDigits && trimmed.length < expectedDigits) {
    return {
      isValid: false,
      isEmpty: false,
      e164: null,
      error: `Too short for ${name} — expected ${expectedDigits} digits after ${getDialCode(iso2)}, you entered ${trimmed.length}.`,
    };
  }
  if (expectedDigits && trimmed.length > expectedDigits) {
    return {
      isValid: false,
      isEmpty: false,
      e164: null,
      error: `Too long for ${name} — expected ${expectedDigits} digits after ${getDialCode(iso2)}, you entered ${trimmed.length}.`,
    };
  }

  return {
    isValid: false,
    isEmpty: false,
    e164: null,
    error: `That is not a valid ${name} phone number.`,
  };
};

export const formatAsYouType = (
  nationalNumber: string,
  iso2: CountryCode,
): string => {
  const digits = String(nationalNumber ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return new AsYouType(iso2).input(digits);
};

export const splitE164 = (
  value: unknown,
  fallbackIso2: CountryCode = 'NG',
): { iso2: CountryCode; nationalNumber: string } => {
  const text = String(value ?? '').trim();
  if (!text) return { iso2: fallbackIso2, nationalNumber: '' };

  const parsed = parsePhoneNumberFromString(text, fallbackIso2);
  if (parsed?.country) {
    return {
      iso2: parsed.country,
      nationalNumber: parsed.nationalNumber.toString(),
    };
  }

  return { iso2: fallbackIso2, nationalNumber: text.replace(/\D/g, '') };
};
