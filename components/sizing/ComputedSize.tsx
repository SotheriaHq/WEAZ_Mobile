
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppText } from '@/components/ui/AppText';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { tokens } from '@/src/styles/tokens';

import type { ComputedSizeState } from '@/src/features/sizing/computedSize';

export const SIZE_EMOJI = '📐';

function SizeHeaderLabel({ tone = 'muted' }: { tone?: 'muted' | 'inverse' }) {
  return (
    <View style={styles.titleRow}>
      <AruIcon name="charts" size={14} theme={tone === 'inverse' ? 'dark' : undefined} />
      <AppText variant="captionBold" tone={tone} numberOfLines={1}>
        Your size
      </AppText>
    </View>
  );
}

export function ComputedSizeChip({
  state,
  onPress,
}: {
  state: ComputedSizeState;
  onPress: () => void;
}) {

  if (state.kind === 'bad-measurements') {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={
          state.problems.length > 0
            ? `${state.problems.length} measurement${state.problems.length === 1 ? '' : 's'} need checking. Open my fittings.`
            : 'Your measurements disagree about your size. Open my fittings.'
        }
        style={({ pressed }) => [styles.chip, pressed ? styles.pressed : null]}
      >
        <LiquidGlassFill glassRole="control" borderRadius={tokens.radius.lg} />
        <SizeHeaderLabel tone="muted" />
        <AppText variant="captionBold" tone="warning" numberOfLines={2}>
          {state.problems.length > 0
            ? `Check ${state.problems.length} measurement${state.problems.length === 1 ? '' : 's'}`
            : 'Measurements disagree'}
        </AppText>
      </Pressable>
    );
  }

  if (state.kind !== 'ready') return null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Your size is ${state.size}. Open my fittings.`}
      style={({ pressed }) => [styles.chip, pressed ? styles.pressed : null]}
    >
      {/* The computed size is the answer: strong brand-purple glass, white text. */}
      <LiquidGlassFill glassRole="brand" borderRadius={tokens.radius.lg} />
      <SizeHeaderLabel tone="inverse" />
      <AppText variant="h2" tone="inverse" numberOfLines={1}>
        {state.size}
      </AppText>
      {state.regionLabel ? (
        <AppText variant="captionRegular" tone="inverse" numberOfLines={1}>
          {state.regionLabel}
        </AppText>
      ) : null}
    </Pressable>
  );
}

export function ComputedSizePanel({ state }: { state: ComputedSizeState }) {
  const frame = styles.panel;
  const glass = <LiquidGlassFill glassRole="control" borderRadius={tokens.radius.lg} />;

  if (state.kind === 'ready') {
    return (
      <View style={frame}>
        {glass}
        <SizeHeaderLabel tone="muted" />
        <AppText variant="display">{state.size}</AppText>
        {state.regionLabel || state.confidenceLabel ? (
          <AppText variant="captionRegular" tone="muted">
            {[state.regionLabel, state.confidenceLabel].filter(Boolean).join(' · ')}
          </AppText>
        ) : null}
        {state.categories.length > 0 ? (
          <View style={styles.categoryWrap}>
            {state.categories.map((entry) => (
              <View key={entry.category} style={styles.categoryPill}>
                <LiquidGlassFill glassRole="ghost" borderRadius={tokens.radius.full} />
                <AppText variant="captionRegular" tone="muted" numberOfLines={1}>
                  {entry.label}
                </AppText>
                <AppText variant="captionBold" numberOfLines={1}>
                  {entry.size}
                </AppText>
              </View>
            ))}
          </View>
        ) : null}
        {state.stale ? (
          <AppText variant="captionRegular" tone="warning">
            These measurements are getting old — worth checking before your next order.
          </AppText>
        ) : null}
      </View>
    );
  }

  if (state.kind === 'charts-unavailable') {
    return (
      <View style={frame}>
        {glass}
        <SizeHeaderLabel tone="muted" />
        <AppText variant="subtitle" tone="muted">
          Not available yet
        </AppText>
        <AppText variant="captionRegular" tone="muted">
          {state.message}
        </AppText>
        <AppText variant="captionRegular" tone="muted">
          Your measurements are saved and brands can still use them for custom orders.
        </AppText>
      </View>
    );
  }

  if (state.kind === 'bad-measurements') {
    return (
      <View style={frame}>
        {glass}
        <SizeHeaderLabel tone="muted" />
        <AppText variant="subtitle" tone="warning">
          Check your measurements
        </AppText>
        <AppText variant="captionRegular" tone="muted">
          {state.disagreementMessage ?? state.problems[0].message}
        </AppText>
        {state.problems.length > 1 ? (
          <AppText variant="captionRegular" tone="muted">
            {state.problems.length - 1} other measurement
            {state.problems.length - 1 === 1 ? '' : 's'} need checking too.
          </AppText>
        ) : null}
      </View>
    );
  }

  return (
    <View style={frame}>
      {glass}
      <SizeHeaderLabel tone="muted" />
      <AppText variant="subtitle" tone="muted">
        Not worked out yet
      </AppText>
      <AppText variant="captionRegular" tone="muted">
        {state.missingLabels.length > 0
          ? `Add ${formatList(state.missingLabels)} below and it appears here.`
          : 'Fill in the points below and it appears here.'}
      </AppText>
    </View>
  );
}

function formatList(items: string[]): string {
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  chip: {
    alignItems: 'flex-start',
    gap: tokens.spacing.xs,
    minWidth: 96,
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
  },
  panel: {
    gap: tokens.spacing.xs,
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.lg,
  },
  categoryWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.xs,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    minHeight: 32,
    maxWidth: '100%',
    borderRadius: tokens.radius.full,
    overflow: 'hidden',
    paddingHorizontal: tokens.spacing.md,
  },
  pressed: {
    opacity: 0.82,
  },
});
