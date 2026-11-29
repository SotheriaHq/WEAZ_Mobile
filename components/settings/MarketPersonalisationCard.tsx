import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { SettingsPanel, SettingsToggleRow } from '@/components/settings/SettingsPrimitives';
import { SettingsSectionHeading } from '@/components/settings/SettingsSectionHeading';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import {
  updateMarketPreferences,
  type MarketPreferences,
  type UpdateMarketPreferencesRequest,
} from '@/src/api/MarketApi';
import { tokens } from '@/src/styles/tokens';
import { useToast } from '@/src/toast/ToastContext';

// Control names and descriptions follow the Privacy Policy §3.4 wording
// (owner-approved, v1.8). Change them only together with the policy.
const COPY = {
  heading: 'Personalisation',
  adultPrompt: 'Personalisation starts only after you confirm, once, that you are 18 or over.',
  adultButton: "I'm 18 or over",
  adultConfirmTitle: 'Confirm you are 18 or over?',
  adultConfirmBody: 'You confirm this once. You can still turn personalisation off at any time.',
  optOutTitle: "Don't personalise my Market",
  optOutDescription:
    'Stops personalised sections and deletes your taste profile. The Market then shows the same sections every shopper sees.',
  regionalTitle: 'Popular in your state',
  regionalDescription:
    'Uses only the state you declared in your profile, not your device location or IP address.',
  regionalNeedsState: 'Add your state to your profile to turn this on.',
} as const;

const ERROR_MESSAGES: Record<string, string> = {
  STATE_REQUIRED: 'Add your state to your profile first.',
  REGIONAL_UNAVAILABLE: 'Popular in your state is not available yet.',
  PROFILE_REQUIRED: 'Finish setting up your profile first.',
};

function messageFor(error: unknown): string {
  const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data;
  const nested = data?.data as Record<string, unknown> | undefined;
  const code = [data?.code, nested?.code].find((value) => typeof value === 'string') as
    | string
    | undefined;
  return (code && ERROR_MESSAGES[code]) || 'Could not save your Market preferences.';
}

type BusyKey = 'adult' | 'personalization' | 'regional';

export function MarketPersonalisationCard({
  preferences,
  onChange,
}: {
  preferences: MarketPreferences;
  onChange: (next: MarketPreferences) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<BusyKey | null>(null);

  const save = useCallback(
    async (key: BusyKey, payload: UpdateMarketPreferencesRequest) => {
      setBusy(key);
      try {
        const next = await updateMarketPreferences(payload);
        if (next) onChange(next);
      } catch (error) {
        toast.error(messageFor(error));
      } finally {
        setBusy(null);
      }
    },
    [onChange, toast],
  );

  const confirmAdult = useCallback(() => {
    Alert.alert(COPY.adultConfirmTitle, COPY.adultConfirmBody, [
      { text: 'Cancel', style: 'cancel' },
      { text: COPY.adultButton, onPress: () => void save('adult', { confirmAdult: true }) },
    ]);
  }, [save]);

  // Nothing to control until the owner switches a feature on.
  if (!preferences.personalizationAvailable && !preferences.regionalAvailable) return null;

  const hasState = Boolean(preferences.declaredState);

  return (
    <SettingsPanel style={styles.card}>
      <SettingsSectionHeading title={COPY.heading} />
      {!preferences.adultConfirmed ? (
        <View style={styles.adult}>
          <AppText variant="captionRegular" tone="muted">
            {COPY.adultPrompt}
          </AppText>
          <Button
            title={busy === 'adult' ? 'Confirming...' : COPY.adultButton}
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onPress={confirmAdult}
          />
        </View>
      ) : (
        <>
          {preferences.personalizationAvailable ? (
            <SettingsToggleRow
              title={COPY.optOutTitle}
              description={COPY.optOutDescription}
              value={!preferences.personalization}
              busy={busy === 'personalization'}
              disabled={busy !== null}
              onChange={(dontPersonalise) =>
                void save('personalization', { personalization: !dontPersonalise })
              }
            />
          ) : null}
          {preferences.regionalAvailable ? (
            <SettingsToggleRow
              title={COPY.regionalTitle}
              description={hasState ? COPY.regionalDescription : COPY.regionalNeedsState}
              value={preferences.regionalOptIn}
              busy={busy === 'regional'}
              // Opting out always works; opting in needs a declared state.
              disabled={busy !== null || (!hasState && !preferences.regionalOptIn)}
              onChange={(next) => void save('regional', { regionalOptIn: next })}
            />
          ) : null}
        </>
      )}
    </SettingsPanel>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: tokens.spacing.sm,
  },
  adult: {
    gap: tokens.spacing.sm,
    alignItems: 'flex-start',
  },
});
