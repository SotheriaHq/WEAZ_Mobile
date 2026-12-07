import type { SizeChart } from '@/src/data/sizeCharts';
import type { CoreMeasurementKey } from '@/src/features/sizing/measurementCatalog';


export type BodyMeasurementsCm = Partial<Record<CoreMeasurementKey, number>>;

export type ChartRowMatch = {
  rowIndex: number;
  basedOn: CoreMeasurementKey[];
  missing: CoreMeasurementKey[];
  usedPrimary: boolean;
};

const PRIMARY_WEIGHT = 2;

const isUsable = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

export function findClosestChartRow(
  chart: Pick<SizeChart, 'rows' | 'measureKeys' | 'primaryKey'>,
  body: BodyMeasurementsCm,
): ChartRowMatch | null {
  const basedOn = chart.measureKeys.filter((key) => isUsable(body[key]));
  if (basedOn.length === 0) return null;

  const missing = chart.measureKeys.filter((key) => !isUsable(body[key]));

  let bestIndex = -1;
  let bestScore = Number.POSITIVE_INFINITY;

  chart.rows.forEach((row, rowIndex) => {
    let score = 0;
    for (const key of basedOn) {
      const column = chart.measureKeys.indexOf(key);
      const chartValue = row.measures[column];
      if (!isUsable(chartValue)) continue;
      const weight = key === chart.primaryKey ? PRIMARY_WEIGHT : 1;
      score += (weight * Math.abs((body[key] as number) - chartValue)) / chartValue;
    }
    if (score < bestScore) {
      bestScore = score;
      bestIndex = rowIndex;
    }
  });

  if (bestIndex < 0) return null;

  return {
    rowIndex: bestIndex,
    basedOn,
    missing,
    usedPrimary: basedOn.includes(chart.primaryKey),
  };
}

export type MeasurementDelta = {
  differenceCm: number;
  label: string;
  tone: 'match' | 'over' | 'under';
};

const MATCH_TOLERANCE_CM = 1;

export function describeDelta(bodyCm: number, chartCm: number): MeasurementDelta {
  const differenceCm = bodyCm - chartCm;
  const rounded = Math.round(Math.abs(differenceCm));
  if (Math.abs(differenceCm) <= MATCH_TOLERANCE_CM) {
    return { differenceCm, label: 'matches', tone: 'match' };
  }
  return differenceCm > 0
    ? { differenceCm, label: `${rounded} cm over`, tone: 'over' }
    : { differenceCm, label: `${rounded} cm under`, tone: 'under' };
}
