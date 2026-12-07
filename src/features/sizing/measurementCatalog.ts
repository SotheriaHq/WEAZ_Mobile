
export type CoreMeasurementKey =
  | 'HEIGHT'
  | 'CHEST_BUST'
  | 'WAIST'
  | 'HIP_SEAT'
  | 'SHOULDER'
  | 'SLEEVE_LENGTH'
  | 'INSEAM'
  | 'NECK_COLLAR';

export type MeasurementSlot = {
  key: CoreMeasurementKey;
  label: string;
  hint: string;
};

export const CORE_MEASUREMENT_SLOTS: readonly MeasurementSlot[] = [
  { key: 'HEIGHT', label: 'Height', hint: 'Crown of head straight to floor (barefoot)' },
  { key: 'CHEST_BUST', label: 'Chest / bust', hint: 'Around the fullest part, under the arms' },
  { key: 'WAIST', label: 'Waist', hint: 'Around the narrowest part, above the belly button' },
  { key: 'HIP_SEAT', label: 'Hips / seat', hint: 'Around the fullest part of your seat' },
  { key: 'SHOULDER', label: 'Shoulder width', hint: 'Across the back, shoulder bone to shoulder bone' },
  { key: 'SLEEVE_LENGTH', label: 'Sleeve length', hint: 'Shoulder bone to wrist, arm slightly bent' },
  { key: 'INSEAM', label: 'Inseam', hint: 'Inside the leg, crotch down to the ankle' },
  { key: 'NECK_COLLAR', label: 'Neck', hint: 'Around the base of the neck, where a collar sits' },
] as const;

export const CORE_MEASUREMENT_KEYS: readonly CoreMeasurementKey[] =
  CORE_MEASUREMENT_SLOTS.map((slot) => slot.key);

const COMPACT_CORE_LABELS: Record<CoreMeasurementKey, string> = {
  HEIGHT: 'Height',
  CHEST_BUST: 'Chest',
  WAIST: 'Waist',
  HIP_SEAT: 'Hip',
  SHOULDER: 'Shoulder',
  SLEEVE_LENGTH: 'Sleeve',
  INSEAM: 'Inseam',
  NECK_COLLAR: 'Neck',
};

export function compactMeasurementLabel(key: string): string {
  const coreKey = resolveCoreMeasurementKey(key);
  if (coreKey) return COMPACT_CORE_LABELS[coreKey];
  return formatMeasurementLabel(key);
}

const CORE_SLOT_BY_KEY = new Map<string, MeasurementSlot>(
  CORE_MEASUREMENT_SLOTS.map((slot) => [slot.key, slot]),
);

const CORE_ALIASES: Record<string, CoreMeasurementKey> = {
  HEIGHT: 'HEIGHT',
  STATURE: 'HEIGHT',
  BODYHEIGHT: 'HEIGHT',
  UNISEXHEIGHT: 'HEIGHT',
  MENHEIGHT: 'HEIGHT',
  WOMENHEIGHT: 'HEIGHT',

  CHEST: 'CHEST_BUST',
  BUST: 'CHEST_BUST',
  FULLBUST: 'CHEST_BUST',
  CHESTBUST: 'CHEST_BUST',
  UNISEXCHEST: 'CHEST_BUST',
  CHESTFULLBUST: 'CHEST_BUST',
  MENCHEST: 'CHEST_BUST',
  WOMENCHESTFULLBUST: 'CHEST_BUST',

  WAIST: 'WAIST',
  NATURALWAIST: 'WAIST',
  UNISEXWAIST: 'WAIST',
  MENWAIST: 'WAIST',
  WOMENWAIST: 'WAIST',

  HIP: 'HIP_SEAT',
  HIPS: 'HIP_SEAT',
  SEAT: 'HIP_SEAT',
  HIPSEAT: 'HIP_SEAT',
  UNISEXHIP: 'HIP_SEAT',
  MENHIP: 'HIP_SEAT',
  WOMENHIP: 'HIP_SEAT',

  SHOULDER: 'SHOULDER',
  SHOULDERWIDTH: 'SHOULDER',
  UNISEXSHOULDER: 'SHOULDER',
  MENSHOULDER: 'SHOULDER',
  WOMENSHOULDERWIDTH: 'SHOULDER',

  SLEEVE: 'SLEEVE_LENGTH',
  SLEEVELENGTH: 'SLEEVE_LENGTH',
  SLEEVELENGTHLONG: 'SLEEVE_LENGTH',
  SLEEVELENGTHSHORT: 'SLEEVE_LENGTH',
  ARMLENGTH: 'SLEEVE_LENGTH',
  UNISEXSLEEVELENGTH: 'SLEEVE_LENGTH',
  MENSLEEVELENGTH: 'SLEEVE_LENGTH',
  WOMENSLEEVELENGTHLONG: 'SLEEVE_LENGTH',

  INSEAM: 'INSEAM',
  INSIDELEG: 'INSEAM',
  UNISEXINSEAM: 'INSEAM',
  MENINSEAM: 'INSEAM',
  WOMENINSEAM: 'INSEAM',

  NECK: 'NECK_COLLAR',
  COLLAR: 'NECK_COLLAR',
  UNISEXNECK: 'NECK_COLLAR',
  COLLARSIZE: 'NECK_COLLAR',
  NECKGIRTH: 'NECK_COLLAR',
  NECKCOLLAR: 'NECK_COLLAR',
  MENNECK: 'NECK_COLLAR',
  WOMENNECK: 'NECK_COLLAR',
};

const EXTRA_MEASUREMENT_HINTS: Record<string, string> = {
  ARMHOLE: 'Around the armhole, through the armpit',
  THIGH: 'Around the fullest part of the thigh',
  KNEE: 'Around the knee cap',
  CALF: 'Around the fullest part of the calf',
  ANKLE: 'Around the ankle bone',
  WRIST: 'Around the wrist bone',
  BICEP: 'Around the fullest part of the upper arm',
  BACKLENGTH: 'Base of the neck down to the waist',
  FRONTLENGTH: 'Base of the neck down to the waist, at the front',
  OUTSEAM: 'Outside the leg, waist down to the ankle',
  RISE: 'Crotch seam up to the waistband',
  TOPLENGTH: 'Shoulder down to where the top should end',
  TROUSERLENGTH: 'Waist down to where the trouser should end',
  DRESSLENGTH: 'Shoulder down to where the dress should end',
  SKIRTLENGTH: 'Waist down to where the skirt should end',
  UNDERBUST: 'Directly under the bust, where a band sits',
  STOMACH: 'Around the widest part of the stomach',
  NAPETOWAIST: 'Base of the neck down to the natural waist',
};

export function compactMeasurementKey(key: string): string {
  return String(key ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function resolveCoreMeasurementKey(key: string): CoreMeasurementKey | null {
  const upper = String(key ?? '')
    .trim()
    .toUpperCase();
  if (CORE_SLOT_BY_KEY.has(upper)) return upper as CoreMeasurementKey;
  return CORE_ALIASES[compactMeasurementKey(key)] ?? null;
}

export function formatMeasurementLabel(key: string): string {
  const core = resolveCoreMeasurementKey(key);
  if (core) return CORE_SLOT_BY_KEY.get(core)!.label;
  return String(key ?? '')
    .replace(/^(MEN|WOMEN|MENS|WOMENS|UNISEX)_/i, '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function getMeasurementHint(key: string): string | null {
  const core = resolveCoreMeasurementKey(key);
  if (core) return CORE_SLOT_BY_KEY.get(core)!.hint;
  const compact = compactMeasurementKey(
    String(key ?? '').replace(/^(MEN|WOMEN|MENS|WOMENS|UNISEX)_/i, ''),
  );
  return EXTRA_MEASUREMENT_HINTS[compact] ?? null;
}

export function readMeasurementScalar(value: unknown): string | null {
  const raw =
    value && typeof value === 'object' && 'value' in (value as Record<string, unknown>)
      ? (value as Record<string, unknown>).value
      : value;
  if (raw == null || typeof raw === 'boolean') return null;
  const parsed = Number(typeof raw === 'string' ? raw.trim() : raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return String(Math.round(parsed * 10) / 10);
}

function keyPriority(key: string): number {
  const upper = String(key ?? '')
    .trim()
    .toUpperCase();
  if (CORE_SLOT_BY_KEY.has(upper)) return 3;
  if (upper.startsWith('MEN_') || upper.startsWith('WOMEN_')) return 2;
  return 1;
}

export type ExtraMeasurement = {
  key: string;
  label: string;
  value: string;
};

export type CollapsedMeasurements = {
  core: Record<CoreMeasurementKey, string | null>;
  coreSavedCount: number;
  missingCoreKeys: CoreMeasurementKey[];
  extras: ExtraMeasurement[];
};

export function collapseMeasurements(
  measurements: Record<string, unknown> | null | undefined,
): CollapsedMeasurements {
  const core = Object.fromEntries(
    CORE_MEASUREMENT_KEYS.map((key) => [key, null]),
  ) as Record<CoreMeasurementKey, string | null>;
  const corePriority = new Map<CoreMeasurementKey, number>();
  const extrasByLabel = new Map<string, { entry: ExtraMeasurement; priority: number }>();

  for (const [rawKey, rawValue] of Object.entries(measurements ?? {})) {
    if (!rawKey || rawKey.startsWith('_')) continue;
    const value = readMeasurementScalar(rawValue);
    if (!value) continue;

    const priority = keyPriority(rawKey);
    const coreKey = resolveCoreMeasurementKey(rawKey);
    if (coreKey) {
      if (core[coreKey] == null || priority > (corePriority.get(coreKey) ?? 0)) {
        core[coreKey] = value;
        corePriority.set(coreKey, priority);
      }
      continue;
    }

    const label = formatMeasurementLabel(rawKey);
    const existing = extrasByLabel.get(label);
    if (!existing || priority > existing.priority) {
      extrasByLabel.set(label, { entry: { key: rawKey, label, value }, priority });
    }
  }

  const missingCoreKeys = CORE_MEASUREMENT_KEYS.filter((key) => core[key] == null);

  return {
    core,
    coreSavedCount: CORE_MEASUREMENT_KEYS.length - missingCoreKeys.length,
    missingCoreKeys,
    extras: Array.from(extrasByLabel.values())
      .map((held) => held.entry)
      .sort((a, b) => a.label.localeCompare(b.label)),
  };
}

export function convertMeasurementValues<K extends string>(
  values: Record<K, string>,
  from: 'CM' | 'IN',
  to: 'CM' | 'IN',
): Record<K, string> {
  if (from === to) return values;
  const factor = from === 'CM' ? 1 / 2.54 : 2.54;
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => {
      const parsed = Number(String(value ?? '').trim());
      if (!Number.isFinite(parsed) || parsed <= 0) return [key, value];
      return [key, String(Math.round(parsed * factor * 10) / 10)];
    }),
  ) as Record<K, string>;
}

export const MEASUREMENT_UNIT_LABELS: Record<'CM' | 'IN', string> = {
  CM: 'Centimetres',
  IN: 'Inches',
};
