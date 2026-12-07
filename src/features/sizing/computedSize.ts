
import type {
  ComputedSizeFitProfile,
  MeasurementProblem,
  SizingRegion,
} from '@/src/api/ProfileApi';

import {
  formatMeasurementLabel,
  resolveCoreMeasurementKey,
  type CoreMeasurementKey,
} from './measurementCatalog';

const REGION_LABELS: Record<SizingRegion, string> = {
  NG_WEST_AFRICA: 'Nigeria / West Africa',
  UK: 'UK',
  US: 'US',
  EU: 'EU',
  INTERNATIONAL: 'International',
};

const CONFIDENCE_LABELS: Record<string, string> = {
  VERY_HIGH: 'Very confident',
  HIGH: 'Confident',
  MODERATE: 'Fair confidence',
  LOW: 'Low confidence',
};

export type CategorySize = { category: string; label: string; size: string };

export type ComputedSizeState =
  | {
      kind: 'ready';
      size: string;
      regionLabel: string | null;
      confidenceLabel: string | null;
      categories: CategorySize[];
      stale: boolean;
    }
  | {
      kind: 'charts-unavailable';
      regionLabel: string | null;
      message: string;
    }
  | {
      kind: 'bad-measurements';
      problems: MeasurementProblem[];
      problemKeys: string[];
      disagreementMessage?: string;
    }
  | {
      kind: 'needs-measurements';
      missingKeys: CoreMeasurementKey[];
      missingLabels: string[];
    };

export function collectMeasurementProblems(
  computed: ComputedSizeFitProfile | null | undefined,
): MeasurementProblem[] {
  const all = [
    ...(computed?.measurementProblems ?? []),
    ...Object.values(computed?.categoryBreakdown ?? {}).flatMap(
      (entry) => entry?.measurementProblems ?? [],
    ),
  ];
  return Array.from(
    new Map(all.map((problem) => [problem.key.toUpperCase(), problem])).values(),
  );
}

export function formatSizingRegion(region: SizingRegion | null | undefined): string | null {
  if (!region) return null;
  return REGION_LABELS[region] ?? String(region).replace(/_/g, ' ');
}

const CHART_UNAVAILABLE_FALLBACK =
  'Standard sizing charts have not been published yet, so a size cannot be estimated. That is a setup step on our side, not something missing from your measurements.';

export function resolveComputedSizeState(
  computed: ComputedSizeFitProfile | null | undefined,
): ComputedSizeState {
  const regionLabel = formatSizingRegion(computed?.preferredRegion);
  const size = computed?.estimatedSize ?? computed?.displayRange ?? null;

  if (size) {
    return {
      kind: 'ready',
      size,
      regionLabel,
      confidenceLabel: computed?.confidenceLabel
        ? (CONFIDENCE_LABELS[computed.confidenceLabel] ?? null)
        : null,
      categories: resolveCategorySizes(computed),
      stale: Boolean(computed?.staleMeasurementWarning),
    };
  }

  const breakdown = Object.values(computed?.categoryBreakdown ?? {});
  const chartlessEntry = breakdown.find((entry) => entry?.sizeChartUnavailable);
  if (chartlessEntry) {
    return {
      kind: 'charts-unavailable',
      regionLabel,
      message: chartlessEntry.warnings?.[0]?.trim() || CHART_UNAVAILABLE_FALLBACK,
    };
  }

  const problems = collectMeasurementProblems(computed);
  if (problems.length > 0) {
    return {
      kind: 'bad-measurements',
      problems,
      problemKeys: problems.map((problem) => problem.key.toUpperCase()),
    };
  }

  const disagreeing = breakdown.find((entry) => entry?.measurementsDisagree);
  if (disagreeing) {
    return {
      kind: 'bad-measurements',
      problems: [],
      problemKeys: [],
      disagreementMessage:
        disagreeing.warnings?.[0]?.trim() ||
        'Your saved measurements point at very different sizes. Re-take them with the measuring guide and your size will settle.',
    };
  }

  const missingKeys = (computed?.missingBaselineMeasurements ?? [])
    .map((key) => resolveCoreMeasurementKey(key))
    .filter((key): key is CoreMeasurementKey => Boolean(key));

  return {
    kind: 'needs-measurements',
    missingKeys,
    missingLabels: missingKeys.map((key) => formatMeasurementLabel(key)),
  };
}

export function resolveCategorySizes(
  computed: ComputedSizeFitProfile | null | undefined,
): CategorySize[] {
  return Object.entries(computed?.categoryBreakdown ?? {})
    .map(([category, recommendation]) => ({
      category,
      label: formatCategoryLabel(category),
      size:
        recommendation?.recommendedSize ??
        recommendation?.estimatedSize ??
        recommendation?.displayRange ??
        '',
    }))
    .filter((entry) => Boolean(entry.size));
}

function formatCategoryLabel(category: string): string {
  return String(category ?? '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}
