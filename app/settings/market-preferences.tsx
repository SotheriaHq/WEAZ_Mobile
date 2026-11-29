import { SettingsSectionHeading } from '@/components/settings/SettingsSectionHeading';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';

import { AppBackButton } from '@/components/ui/AppBackButton';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { SettingsPanel } from '@/components/settings/SettingsPrimitives';
import { MarketPersonalisationCard } from '@/components/settings/MarketPersonalisationCard';
import {
  deleteMarketSuppression,
  getMarketPreferences,
  getMarketSuppressions,
  resetFeedPreferences,
  type MarketPreferences,
  type MarketSignalTargetType,
  type MarketSuppression,
  type MarketSuppressionType,
} from '@/src/api/MarketApi';
import { useAuth } from '@/src/auth/AuthContext';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { MuseLoader } from '@/components/ui/MuseLoader';

const targetTypeLabel: Record<MarketSignalTargetType, string> = {
  PRODUCT: 'Product',
  COLLECTION: 'Collection',
  DESIGN: 'Design',
  BRAND: 'Brand',
  CATEGORY: 'Category',
  SECTION: 'Market section',
  SUGGESTION_BLOCK: 'Suggestion block',
};

const suppressionTypeLabel: Record<MarketSuppressionType, string> = {
  HIDE_ITEM: 'Hidden item',
  NOT_INTERESTED: 'Not interested',
  HIDE_BRAND: 'Hidden brand',
  HIDE_CATEGORY: 'Hidden category',
  HIDE_SECTION: 'Hidden section',
  HIDE_SUGGESTION_BLOCK: 'Hidden suggestion block',
  SHOW_LESS: 'Show less often',
};

// First sentence is the Privacy Policy §3.4 wording (owner-approved, v1.8).
const RESET_DESCRIPTION =
  'Deletes your taste profile and starts it again from new activity only. It does not delete your account, orders, saved items or hidden content list.';

function formatDate(value?: string | null) {
  if (!value) return 'Recently hidden';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently hidden';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function getSuppressionLabel(suppression: MarketSuppression) {
  if (suppression.sectionKey) return suppression.sectionKey;
  if (suppression.suggestionBlockKey) return suppression.suggestionBlockKey;
  if (suppression.targetId) return suppression.targetId;
  if (suppression.brandId) return suppression.brandId;
  if (suppression.categoryId) return suppression.categoryId;
  return suppressionTypeLabel[suppression.suppressionType];
}

function getSuppressionDescription(suppression: MarketSuppression) {
  const parts = [
    targetTypeLabel[suppression.targetType],
    suppressionTypeLabel[suppression.suppressionType],
    suppression.reason ? `Reason: ${suppression.reason.replace(/[-_]/g, ' ')}` : null,
  ].filter(Boolean);
  return parts.join(' / ');
}

function EmptyHiddenState() {
  return (
    <SettingsPanel style={styles.emptyCard}>
      <AppText variant="bodyBold">Nothing hidden yet</AppText>
      <AppText variant="captionRegular" tone="muted" style={styles.centerText}>
        Items you mark as not interested in market sections or suggestions will appear here.
      </AppText>
    </SettingsPanel>
  );
}

function HiddenContentRow({
  item,
  busy,
  onRestore,
}: {
  item: MarketSuppression;
  busy: boolean;
  onRestore: (item: MarketSuppression) => void;
}) {
  return (
    <SettingsPanel style={styles.suppressionCard}>
      <View style={styles.rowHeader}>
        <View style={styles.rowCopy}>
          <AppText variant="bodyBold" numberOfLines={1}>
            {getSuppressionLabel(item)}
          </AppText>
          <AppText variant="captionRegular" tone="muted" numberOfLines={2}>
            {getSuppressionDescription(item)}
          </AppText>
          <AppText variant="captionRegular" tone="muted">
            Hidden {formatDate(item.createdAt)}
          </AppText>
        </View>
        <Button
          title={busy ? 'Restoring...' : 'Restore'}
          size="sm"
          variant="outline"
          disabled={busy}
          onPress={() => onRestore(item)}
        />
      </View>
    </SettingsPanel>
  );
}

export default function MarketPreferencesScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { status, isAuthenticated } = useAuth();
  const [suppressions, setSuppressions] = useState<MarketSuppression[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busySuppressionId, setBusySuppressionId] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [preferences, setPreferences] = useState<MarketPreferences | null>(null);

  const loadSuppressions = useCallback(async () => {
    if (!isAuthenticated) {
      setSuppressions([]);
      setPreferences(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);
    // Personalisation choices load alongside; if they fail the card stays hidden.
    const preferencesRequest = getMarketPreferences().catch(() => null);
    try {
      const nextSuppressions = await getMarketSuppressions();
      setSuppressions(nextSuppressions);
    } catch {
      setLoadError('Unable to load hidden content right now.');
    } finally {
      setPreferences(await preferencesRequest);
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (status === 'loading') return;
    void loadSuppressions();
  }, [loadSuppressions, status]);

  const sortedSuppressions = useMemo(
    () =>
      [...suppressions].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [suppressions],
  );

  const restoreSuppression = useCallback(
    async (suppression: MarketSuppression) => {
      const previous = suppressions;
      setBusySuppressionId(suppression.id);
      setSuppressions((current) => current.filter((item) => item.id !== suppression.id));
      try {
        await deleteMarketSuppression(suppression.id);
        toast.success('Content restored to future market results.');
      } catch {
        setSuppressions(previous);
        toast.error('Could not restore that content.');
      } finally {
        setBusySuppressionId(null);
      }
    },
    [suppressions, toast],
  );

  const confirmReset = useCallback(() => {
    Alert.alert(
      'Reset market preferences?',
      RESET_DESCRIPTION,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            setResetBusy(true);
            void resetFeedPreferences({
              resetType: 'ALL',
              reason: 'mobile_settings_reset',
            })
              .then(() => {
                toast.success('Fresh market preference baseline recorded.');
              })
              .catch(() => {
                toast.error('Could not reset market preferences.');
              })
              .finally(() => {
                setResetBusy(false);
              });
          },
        },
      ],
    );
  }, [toast]);

  const listHeader = (
    <View style={styles.headerContent}>
      {preferences ? (
        <MarketPersonalisationCard preferences={preferences} onChange={setPreferences} />
      ) : null}
      <SettingsPanel style={styles.infoCard}>
        <SettingsSectionHeading title="Hidden / Not interested content" />
        <AppText variant="captionRegular" tone="muted">
          Restored items become eligible for future market sections and suggestion blocks.
        </AppText>
      </SettingsPanel>
      {loadError ? (
        <SettingsPanel style={[styles.errorCard, { borderColor: theme.colors.danger }]}>
          <AppText variant="bodyBold" tone="danger">
            Could not load preferences
          </AppText>
          <AppText variant="captionRegular" tone="muted">
            {loadError}
          </AppText>
          <Button title="Retry" size="sm" variant="outline" onPress={() => void loadSuppressions()} />
        </SettingsPanel>
      ) : null}
    </View>
  );

  const listFooter = (
    <SettingsPanel style={[styles.resetCard, { borderColor: theme.colors.warning }]}>
      <View style={styles.resetCopy}>
        <SettingsSectionHeading title="Reset market preferences" />
        <AppText variant="captionRegular" tone="muted">
          {RESET_DESCRIPTION}
        </AppText>
      </View>
      <Button
        title={resetBusy ? 'Resetting...' : 'Reset preferences'}
        variant="danger"
        disabled={resetBusy}
        onPress={confirmReset}
      />
    </SettingsPanel>
  );

  if (status === 'loading' || loading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
          <AppBackButton fallbackHref="/settings" />
          <View style={styles.headerCopy}>
            <AppText variant="title">Market preferences</AppText>
            <AppText variant="captionRegular" tone="muted" numberOfLines={1}>
              Hidden content and reset controls
            </AppText>
          </View>
        </View>
        <View style={styles.stateWrap}>
          <MuseLoader size={20} />
          <AppText variant="body" tone="muted">
            Loading market preferences...
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
          <AppBackButton fallbackHref="/settings" />
          <View style={styles.headerCopy}>
            <AppText variant="title">Market preferences</AppText>
            <AppText variant="captionRegular" tone="muted" numberOfLines={1}>
              Sign in to manage preference controls
            </AppText>
          </View>
        </View>
        <View style={styles.stateWrap}>
          <AppText variant="bodyBold">Sign in required</AppText>
          <AppText variant="bodyRegular" tone="muted" style={styles.centerText}>
            Account-level hidden content and reset controls are available after sign in.
          </AppText>
          <Button title="Sign in" onPress={() => drillDownPush('/(auth)/login' as never)} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
        <AppBackButton fallbackHref="/settings" />
        <View style={styles.headerCopy}>
          <AppText variant="title">Market preferences</AppText>
          <AppText variant="captionRegular" tone="muted" numberOfLines={1}>
            Hidden content and reset controls
          </AppText>
        </View>
      </View>

      <FlatList
        data={sortedSuppressions}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <HiddenContentRow
            item={item}
            busy={busySuppressionId === item.id}
            onRestore={restoreSuppression}
          />
        )}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={!loadError ? <EmptyHiddenState /> : null}
        ListFooterComponent={listFooter}
        refreshing={loading}
        onRefresh={() => void loadSuppressions()}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          // The reset card at the end clears the home indicator with room to spare.
          { paddingBottom: insets.bottom + tokens.spacing['2xl'] },
        ]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.md,
    borderBottomWidth: 0,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  content: {
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.lg,
  },
  headerContent: {
    gap: tokens.spacing.md,
  },
  infoCard: {
    gap: tokens.spacing.xs,
  },
  errorCard: {
    gap: tokens.spacing.sm,
  },
  emptyCard: {
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  suppressionCard: {
    gap: tokens.spacing.sm,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spacing.xs,
  },
  resetCard: {
    gap: tokens.spacing.md,
  },
  resetCopy: {
    gap: tokens.spacing.sm,
  },
  stateWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.xl,
  },
  centerText: {
    textAlign: 'center',
  },
});
