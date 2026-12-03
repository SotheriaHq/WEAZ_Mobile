import React from 'react';
import { useCommitCost } from '@/src/perf/commitCost';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { AruIcon } from '@/components/icons/AruIcon';
import { SettingsSectionHeading } from '@/components/settings/SettingsSectionHeading';
import { AppBackButton } from '@/components/ui/AppBackButton';
import { AppText } from '@/components/ui/AppText';
import { useAuth } from '@/src/auth/AuthContext';
import { isBrandAccount } from '@/src/auth/brandAccess';
import { useStoreSetupStatus } from '@/src/hooks/useStoreSetupStatus';
import type { AruIconLookupName } from '@/src/icons/aruIconRegistry';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { navPerf } from '@/src/utils/navPerf';
import { drillDownPush, topLevelNavigate } from '@/src/utils/mobileNavigation';

type SettingsRow = {
  emoji: string;
  icon?: AruIconLookupName;
  title: string;
  subtitle?: string;
  metadata?: string;
  danger?: boolean;
  requiresStoreSetup?: boolean;
  requiresStudio?: boolean;
  onPress?: () => void;
};

type SettingsSection = {
  title: string;
  rows: SettingsRow[];
};

function SettingRow({
  row,
  isDestructive,
}: {
  row: SettingsRow;
  isDestructive?: boolean;
}) {
  const { theme } = useTheme();

  return (
    <Pressable
      onPress={row.onPress}
      disabled={!row.onPress}
      accessibilityRole={row.onPress ? 'button' : undefined}
      accessibilityLabel={row.title}
      style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
    >
      <View
        style={[
          styles.iconWrap,
          {
            backgroundColor: theme.colors.surfaceAlt,
          },
        ]}
      >
        {row.icon ? (
          <AruIcon name={row.icon} size={20} label={`${row.title} icon`} />
        ) : (
          <AppText variant="body" accessibilityLabel={`${row.title} icon`}>
            {row.emoji}
          </AppText>
        )}
      </View>
      <View style={styles.rowCopy}>
        {/* Labels wrap fully; a row grows rather than cutting its words off. */}
        <AppText variant="bodyBold" tone={row.danger ? 'danger' : 'default'}>
          {row.title}
        </AppText>
        {row.subtitle ? (
          <AppText variant="small" tone="muted">
            {row.subtitle}
          </AppText>
        ) : null}
      </View>
      {row.metadata ? (
        <AppText
          variant="captionRegular"
          tone="muted"
          style={styles.metadata}
        >
          {row.metadata}
        </AppText>
      ) : null}
      {row.onPress ? (
        <AppText variant="subtitle" tone="muted" style={styles.chevron}>
          ›
        </AppText>
      ) : null}
    </Pressable>
  );
}

/*
  Rule 37: the label, then a divider on its row; the section itself is bare.
  No card fill, shadow or row rules under it — the heading is the separator.
*/
function SettingsSectionBlock({ section }: { section: SettingsSection }) {
  return (
    <View style={styles.sectionWrap}>
      <SettingsSectionHeading title={section.title} />
      <View style={styles.section}>
        {section.rows.map((row) => (
          <SettingRow key={`${section.title}-${row.title}`} row={row} isDestructive={row.danger} />
        ))}
      </View>
    </View>
  );
}

export default function SettingsScreen() {
  // First, so it times this screen's whole first render (see commitCost.ts).
  useCommitCost('Settings');
  const { theme } = useTheme();
  const { user, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const isBrand = isBrandAccount(user);
  const setup = useStoreSetupStatus();
  const storeReady = setup.isSetupComplete === true;

  React.useEffect(() => {
    navPerf.screenMounted('profile-to-settings');
    navPerf.firstVisibleUi('profile-to-settings');
  }, []);

  React.useLayoutEffect(() => {
    navPerf.shellVisible('profile-to-settings');
  }, []);

  const sections = React.useMemo<SettingsSection[]>(() => {
    const base: SettingsSection[] = [
      {
        title: 'Account',
        rows: [
          {
            emoji: '👤',
            icon: 'me',
            title: 'Your bio',
            subtitle: 'Photo, name, username, phone, location',
            // `from` is what brings the user back HERE. Your bio lives in the
            // (tabs) group, and popping that group boundary lands on Runway
            // rather than on Settings — see the note in me-edit.tsx.
            onPress: () =>
              drillDownPush({
                pathname: '/(tabs)/me-edit',
                params: { from: '/settings' },
              } as never),
          },
        ],
      },
      {
        title: 'Privacy & Security',
        rows: [
          {
            emoji: '🔒',
            icon: 'protection',
            title: 'Account security',
            subtitle: 'Email, phone, password, sessions and verification',
            onPress: () => drillDownPush('/settings/account-security' as never),
          },
          {
            emoji: '🛡️',
            icon: 'protection',
            title: 'Privacy controls',
            subtitle: 'Visibility, analytics, blocked users',
            onPress: () => drillDownPush('/settings/privacy' as never),
          },
        ],
      },
      {
        title: 'Notifications',
        rows: [
          {
            emoji: '🔔',
            title: 'Push notifications',
            subtitle: 'Likes, comments, messages',
            onPress: () => drillDownPush('/settings/notifications' as never),
          },
          {
            emoji: '📧',
            icon: 'inbox',
            title: 'Email notifications',
            subtitle: 'Orders and account updates',
            onPress: () =>
              drillDownPush('/settings/email-preferences' as never),
          },
        ],
      },
      // Shopping — shopper-only, and settings ONLY.
      //
      // Two rows are gone. "Saved runway" and "Measurements / My fits" were not
      // settings at all: they navigated to a tab on the profile screen, so a
      // brand tapping "Saved runway" was handed a shopper profile rendered with
      // brand data, and a shopper got a round trip out of Settings to a screen
      // they reach in one tap from the nav bar. Settings rows open settings.
      {
        title: 'Shopping',
        rows: [
          {
            emoji: '↔️',
            title: 'Sizing settings',
            subtitle: 'Region, fit preference, and auto-apply',
            onPress: () => drillDownPush('/settings/sizing' as never),
          },
          {
            emoji: '📐',
            icon: 'charts',
            title: 'Size charts',
            subtitle: 'Find your size on common charts, and how to measure',
            // A top-level destination now (it is on the island), so navigate to
            // the tab rather than push a second copy of it over Settings.
            onPress: () => topLevelNavigate('/charts' as never),
          },
          {
            emoji: '🧵',
            title: 'Market preferences',
            subtitle: 'Hidden content and market reset controls',
            onPress: () =>
              drillDownPush('/settings/market-preferences' as never),
          },
          {
            emoji: '💱',
            title: 'Currency',
            subtitle: 'See prices in your currency; you pay in Naira',
            onPress: () => drillDownPush('/settings/currency' as never),
          },
          {
            emoji: '💳',
            title: 'Payment settings',
            subtitle: 'Checkout, receipts, and payment policy',
            onPress: () => drillDownPush('/settings/payment' as never),
          },
        ],
      },
      {
        title: 'App preferences',
        rows: [
          {
            emoji: '⬆️',
            title: 'Upload preferences',
            subtitle: 'Quality limits and data usage',
            onPress: () =>
              drillDownPush('/settings/upload-preferences' as never),
          },
          {
            emoji: '🌗',
            title: 'Theme',
            subtitle: 'Light, Dark, or System default',
            onPress: () => drillDownPush('/settings/theme' as never),
          },
        ],
      },
      {
        title: 'Support',
        rows: [
          {
            emoji: '❓',
            title: 'Help center',
            subtitle: 'Guides and common questions',
            onPress: () => drillDownPush('/settings/support' as never),
          },
          {
            emoji: '⚠️',
            title: 'Report a problem',
            subtitle: 'Get to the right support path',
            onPress: () => drillDownPush('/settings/support' as never),
          },
          {
            emoji: '📄',
            title: 'Terms & conditions',
            onPress: () => drillDownPush('/legal/terms' as never),
          },
          {
            emoji: '🛡️',
            icon: 'protection',
            title: 'Privacy policy',
            onPress: () => drillDownPush('/legal/privacy' as never),
          },
          {
            emoji: '⚖️',
            title: 'Legal center',
            onPress: () => drillDownPush('/legal' as never),
          },
        ],
      },
      {
        title: 'Account actions',
        rows: [
          {
            emoji: '🚪',
            title: 'Sign out',
            subtitle: 'Sign out of this device',
            onPress: () => {
              // Browse-first: after sign-out the home surface is the guest
              // Runway, never the auth screen.
              void signOut();
              router.replace('/(tabs)' as never);
            },
          },
          {
            emoji: '🗑️',
            title: 'Delete account',
            subtitle: 'Permanently remove your ARU account',
            danger: true,
            onPress: () => drillDownPush('/settings/delete-account' as never),
          },
        ],
      },
    ];

    if (!isBrand) return base;

    // A brand does not shop. Sizing, size charts, market preferences and
    // checkout settings are all buyer surfaces, and leaving them in the brand's
    // Settings is what put a brand on a shopper profile in the first place.
    const brandSections = base.filter(
      (section) => section.title !== 'Shopping',
    );
    const shoppingIndex = base.findIndex(
      (section) => section.title === 'Shopping',
    );
    const insertAt =
      shoppingIndex === -1 ? brandSections.length : shoppingIndex;

    const combined: SettingsSection[] = [
      ...brandSections.slice(0, insertAt),
      {
        title: 'Business',
        rows: [
          { emoji: '👥', icon: 'customers-staff', requiresStoreSetup: true, title: 'Customer settings', subtitle: 'Purchase threshold · paid plans', onPress: () => drillDownPush('/settings/customers' as never) },
          {
            emoji: '🏪',
            icon: 'market',
            title: 'Store profile',
            requiresStoreSetup: true,
            requiresStudio: true,
            subtitle: 'Brand identity and public profile',
            onPress: () => topLevelNavigate({ pathname: '/studio', params: { routeKey: 'storeProfile' } } as never),
          },
          {
            emoji: '🧵',
            title: 'Billing & subscriptions',
            subtitle: 'Plans, upgrades, history and payment methods',
            onPress: () => drillDownPush('/settings/subscriptions' as never),
          },
          {
            emoji: '🗂️',
            title: 'Private design access',
            subtitle: 'Viewer requests and approved access',
            requiresStoreSetup: true,
            requiresStudio: true,
            onPress: () => topLevelNavigate({ pathname: '/studio', params: { routeKey: 'privateDesignAccess' } } as never),
          },
          {
            emoji: '✅',
            title: 'Verification',
            requiresStoreSetup: true,
            requiresStudio: true,
            subtitle: 'Brand approval and documents',
            onPress: () => topLevelNavigate({ pathname: '/studio', params: { routeKey: 'verification' } } as never),
          },
          {
            emoji: '🏦',
            icon: 'bank-payout',
            title: 'Payouts',
            requiresStoreSetup: true,
            requiresStudio: true,
            subtitle: 'Bank and settlement settings',
            onPress: () => topLevelNavigate({ pathname: '/studio', params: { routeKey: 'payoutSettings' } } as never),
          },
        ],
      },
      ...brandSections.slice(insertAt),
    ];

    return combined.map((section) => ({
      ...section,
      rows: section.rows.filter(
        (row) => (!row.requiresStoreSetup || storeReady) && (!row.requiresStudio || user?.type === 'BRAND'),
      ),
    }));
  }, [isBrand, signOut, user, storeReady]);

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: theme.colors.bg }]}
      edges={['top']}
    >
      <View style={styles.header}>
        <AppBackButton fallbackHref="/(tabs)/me" />
        <View style={styles.headerCopy}>
          <AppText variant="title">Settings</AppText>
          <AppText variant="captionRegular" tone="muted">
            Account, shopping, privacy, and support
          </AppText>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          // The last row clears the home indicator with room to spare.
          { paddingBottom: insets.bottom + tokens.spacing['2xl'] },
        ]}
      >
        {sections.map((section) => (
          <SettingsSectionBlock key={section.title} section={section} />
        ))}
      </ScrollView>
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
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  content: {
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.lg,
    gap: tokens.spacing.lg,
  },
  sectionWrap: {
    gap: tokens.spacing.sm,
  },
  sectionTitle: {
    paddingHorizontal: tokens.spacing.xs,
    letterSpacing: 0,
  },
  section: {
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
  },
  rowDivider: {
    borderBottomWidth: 2,
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
  },
  rowPressed: {
    opacity: 0.78,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: tokens.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  metadata: {
    maxWidth: 92,
    flexShrink: 1,
  },
  chevron: {
    flexShrink: 0,
    width: 16,
    textAlign: 'right',
  },
});
