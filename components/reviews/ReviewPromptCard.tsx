import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { ReviewPromptDto } from '@/src/api/ReviewApi';
import { tokens } from '@/src/styles/tokens';
import { targetLabel } from './reviewDisplay';

type Props = {
  prompt: ReviewPromptDto;
  onReview: (prompt: ReviewPromptDto) => void;
  onSkip: (prompt: ReviewPromptDto) => void;
  skipping?: boolean;
};

export default function ReviewPromptCard({ prompt, onReview, onSkip, skipping = false }: Props) {
  return (
    <Card padding="md" style={styles.card}>
      <View style={styles.copy}>
        <AppText variant="bodyBold">{targetLabel(prompt.targetType).replace(/^./,char=>char.toUpperCase())} review</AppText>
        <AppText variant="captionRegular" tone="muted">{prompt.orderId ? `Order #${prompt.orderId.slice(0,8).toUpperCase()}` :
          prompt.customOrderId ? `Order #${prompt.customOrderId.slice(0,8).toUpperCase()}` : 'Completed purchase'}</AppText>
      </View>
      <View style={styles.actions}>
        <Button title="Write review" variant="neutralOutline" size="md" style={styles.action} onPress={() => onReview(prompt)} />
        <Button title="Skip" size="md" variant="ghost" style={styles.action} loading={skipping} onPress={() => onSkip(prompt)} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: tokens.spacing.md,
  },
  copy: {
    gap: tokens.spacing.xs,
  },
  action: {
    flex: 1,
    minWidth: 44,
  },
  actions: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
});
