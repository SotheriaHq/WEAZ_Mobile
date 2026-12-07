import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

export type AttentionTone = 'danger' | 'warning' | 'primary' | 'neutral';

export interface AttentionItem {
  id: string;
  tone: AttentionTone;
  marker: string;
  title: string;
  body: string;
  meta?: string;
  action?: {
    label: string;
    onPress: () => void;
    loading?: boolean;
  };
  secondaryAction?: {
    label: string;
    onPress: () => void;
    loading?: boolean;
  };
}

const TONE_RANK: Record<AttentionTone, number> = {
  danger: 0,
  warning: 1,
  primary: 2,
  neutral: 3,
};

export function OrderAttentionPanel({ items }: { items: AttentionItem[] }) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);

  const ordered = useMemo(
    () => [...items].sort((left, right) => TONE_RANK[left.tone] - TONE_RANK[right.tone]),
    [items],
  );

  if (ordered.length === 0) return null;

  const lead = ordered[0];
  const toneColor =
    lead.tone === 'danger'
      ? theme.colors.danger
      : lead.tone === 'warning'
        ? theme.colors.warning
        : lead.tone === 'primary'
          ? theme.colors.primary
          : theme.colors.textMuted;

  const extra = ordered.length - 1;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${ordered.length} item${ordered.length === 1 ? '' : 's'} need your attention. ${lead.title}`}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            ...tokens.elevation.sm,
          },
          pressed ? { opacity: 0.9 } : null,
        ]}
      >
        {/* A rule in the tone, not a full coloured border: urgency without
            drawing a box around it. */}
        <View style={[styles.spine, { backgroundColor: toneColor }]} />
        <AppText variant="subtitle">{lead.marker}</AppText>
        <View style={styles.copy}>
          <AppText variant="cardTitle" numberOfLines={1}>
            {lead.title}
          </AppText>
          <AppText variant="small" tone="muted" numberOfLines={1}>
            {extra > 0 ? `${lead.body} · +${extra} more` : lead.body}
          </AppText>
        </View>
        <AppText variant="subtitle" tone="muted">
          ›
        </AppText>
      </Pressable>

      <AppBottomSheet
        visible={open}
        onClose={() => setOpen(false)}
        title="Needs your attention"
        subtitle={`${ordered.length} update${ordered.length === 1 ? '' : 's'} on this order`}
        showCloseButton
      >
        <View style={styles.sheetBody}>
          {ordered.map((item, index) => (
            <View
              key={item.id}
              style={[
                styles.sheetItem,
                index < ordered.length - 1
                  ? {
                      borderBottomColor: theme.colors.border,
                      borderBottomWidth: 2,
                    }
                  : null,
              ]}
            >
              <AppText variant="cardTitle">
                {item.marker} {item.title}
              </AppText>
              <AppText variant="small" tone="muted">
                {item.body}
              </AppText>
              {item.meta ? (
                <AppText variant="captionRegular" tone="muted">
                  {item.meta}
                </AppText>
              ) : null}
              {item.action || item.secondaryAction ? (
                <View style={styles.actionRow}>
                  {item.action ? (
                    <Button
                      title={item.action.label}
                      variant={item.secondaryAction ? 'primary' : 'secondary'}
                      size="sm"
                      loading={item.action.loading}
                      onPress={() => {
                        setOpen(false);
                        item.action?.onPress();
                      }}
                      style={styles.actionButton}
                    />
                  ) : null}
                  {item.secondaryAction ? (
                    <Button
                      title={item.secondaryAction.label}
                      variant="secondary"
                      size="sm"
                      loading={item.secondaryAction.loading}
                      onPress={() => {
                        setOpen(false);
                        item.secondaryAction?.onPress();
                      }}
                      style={styles.actionButton}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </AppBottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    paddingVertical: tokens.spacing.md,
    paddingRight: tokens.spacing.md,
    paddingLeft: tokens.spacing.md,
    overflow: 'hidden',
  },
  spine: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  sheetBody: {
    gap: tokens.spacing.md,
  },
  sheetItem: {
    gap: tokens.spacing.xs,
    paddingBottom: tokens.spacing.md,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.xs,
  },
  actionButton: {
    flexGrow: 1,
    flexBasis: '46%',
  },
});

export default OrderAttentionPanel;
