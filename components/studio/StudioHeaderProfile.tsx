import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppText } from '@/components/ui/AppText';
import type { AruIconLookupName } from '@/src/icons/aruIconRegistry';
import { getProfileMenuWidth } from '@/components/ui/AppFloatingMenu';
import { AppQrSheet } from '@/components/ui/AppQrSheet';
import { StableImage } from '@/components/ui/StableImage';
import { PublicOwnerMediaImage } from '@/components/ui/PublicOwnerMediaImage';
import { usePublicOwnerMedia } from '@/src/hooks/usePublicOwnerMedia';
import type { AuthUser } from '@/src/auth/AuthContext';
import { useAuth } from '@/src/auth/AuthContext';
import { useAndroidOverlaySystemBars } from '@/src/system/AndroidSystemBars';
import { useResolvedImageAsset } from '@/src/hooks/useResolvedImageUri';
import { getMediaUrlIdentity } from '@/src/utils/mediaUrlPolicy';
import { getMediaSessionEpoch } from '@/src/utils/mediaUrlSession';
import { drillDownPush } from '@/src/utils/mobileNavigation';
import { getActiveBrandId } from '@/src/auth/brandAccess';
import { env } from '@/src/config/env';
import { useBrandCommerceAccess } from '@/src/hooks/useBrandCommerceAccess';
import { useTheme } from '@/src/theme/ThemeProvider';
import { tokens } from '@/src/styles/tokens';
import { getAvatarFallback, resolveProfileImageSource } from '@/src/utils/profileImage';

/** Height of the Studio header, below the safe-area inset. */
const STUDIO_HEADER_HEIGHT = 68;
const MENU_EXIT_MS = 320;

/**
 * The Studio's identity header — avatar, search, and the profile dropdown.
 *
 * This used to live inside `app/(tabs)/studio/webview.tsx` and therefore
 * existed on exactly one Studio screen. Studio is not one screen: Finance and
 * Staff are native, and a brand landing on either of them lost the avatar, the
 * profile menu, and every route that menu is the only way to reach. The header
 * is the Studio's chrome, so it belongs to the Studio rather than to the
 * WebView that happens to render most of it.
 */

function getDisplayName(user: AuthUser | null) {
  if (!user) return 'Profile';

  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return (
    (user.type === 'BRAND' ? user.brandFullName?.trim() : fullName) ||
    (user.type === 'BRAND' ? fullName : user.brandFullName?.trim()) ||
    user.username?.trim() ||
    user.email?.split('@')[0]?.trim() ||
    'Profile'
  );
}

type StudioAvatar = {
  uri: string | null;
  initials: string;
  imageKey: string;
  onError: () => void;
  publicMedia: ReturnType<typeof usePublicOwnerMedia>;
};

/** One eager, actor-bound canonical avatar for both Studio header and menu. */
export function useStudioProfileAvatar(user: AuthUser | null): StudioAvatar {
  const avatar = resolveProfileImageSource(user);
  const enabled = Boolean(user?.id);
  const hasSource = enabled && Boolean(avatar.src || avatar.fileId);
  const { uri, loading, refreshUri } = useResolvedImageAsset({
    src: avatar.src, fileId: avatar.fileId, enabled,
  });
  const publicMedia=usePublicOwnerMedia({actorId:user?.id,subjectId:user?.id,workspaceId:getActiveBrandId(user),fileId:avatar.fileId,slot:'avatar',revision:user?.profilePhotoUpdatedAt,fallbackUri:enabled?uri:null,enabled});
  const identityKey = [
    getMediaSessionEpoch(),
    user?.id ?? 'guest',
    avatar.fileId ?? '',
    avatar.src ? getMediaUrlIdentity(avatar.src) : '',
    user?.profilePhotoUpdatedAt ?? '',
  ].join(':');
  const activeKey = useRef<string | null>(identityKey);
  const retriedKey = useRef<string | null>(null);
  const [retryGeneration, setRetryGeneration] = useState<{ key: string; count: number } | null>(null);
  useLayoutEffect(() => { activeKey.current = identityKey; return () => { activeKey.current = null; }; }, [identityKey]);

  const retry = useCallback(() => {
    if (!hasSource || retriedKey.current === identityKey || activeKey.current !== identityKey) return;
    retriedKey.current = identityKey;
    void refreshUri().then(next => {
      if (next && activeKey.current === identityKey) {
        setRetryGeneration(previous => ({ key: identityKey, count: previous?.key === identityKey ? previous.count + 1 : 1 }));
      }
    }).catch(() => undefined);
  }, [hasSource, identityKey, refreshUri]);

  // An initial transient resolution error must not leave the header waiting
  // for the dropdown to launch a second, separately scoped image request.
  useEffect(() => { if (hasSource && !uri && !loading) retry(); }, [hasSource, uri, loading, retry]);
  return {
    uri: enabled ? uri : null,
    initials: getAvatarFallback(getDisplayName(user), user?.username),
    imageKey: `${identityKey}:${retryGeneration?.key === identityKey ? retryGeneration.count : 0}`,
    onError: retry,
    publicMedia,
  };
}

function StudioAvatarImage({ avatar, size }: { avatar: StudioAvatar; size: number }) {
  const { theme } = useTheme();
  const dimensions = { width: size, height: size };
  if (avatar.publicMedia.cacheKey) return <PublicOwnerMediaImage media={avatar.publicMedia} containerStyle={dimensions} imageStyle={dimensions} onError={avatar.onError} />;
  return (
    <StableImage
      key={avatar.imageKey}
      uri={avatar.uri ?? undefined}
      resizeMode="cover"
      fadeDuration={0}
      containerStyle={dimensions}
      imageStyle={dimensions}
      onError={avatar.onError}
      fallback={
        <View style={[StyleSheet.absoluteFill, styles.avatarInitialsBg, { backgroundColor: theme.colors.primarySoft }]}>
          <AppText variant={size >= 44 ? 'subtitle' : 'captionBold'} tone="primary">{avatar.initials}</AppText>
        </View>
      }
    />
  );
}

export function StudioHeaderActions({
  avatar,
  onProfilePress,
  compact = false,
}: {
  avatar: StudioAvatar;
  onProfilePress: () => void;
  /** Smaller controls, so they fit beside the title on one header row. */
  compact?: boolean;
}) {
  const { theme } = useTheme();

  return (
    <View style={styles.headerActions}>
      <Pressable
        onPress={onProfilePress}
        accessibilityRole="button"
        accessibilityLabel="Open profile menu"
        style={({ pressed }) => [
          styles.headerAvatarButton,
          compact ? styles.headerAvatarCompact : null,
          { backgroundColor: theme.colors.primarySoft },
          pressed ? styles.pressed : null,
        ]}
        testID="studio-header-profile"
      >
        <StudioAvatarImage avatar={avatar} size={compact ? 34 : 40} />
      </Pressable>
    </View>
  );
}

type StudioMenuItem = {
  key: string;
  emoji: string;
  icon?: AruIconLookupName;
  label: string;
  tone?: 'default' | 'danger';
  onPress: () => void;
};

export function StudioProfileMenu({
  visible,
  user,
  avatar,
  topOffset: topOffsetProp,
  onClose,
  onOpenProfile,
  onOpenNotifications,
  onOpenSearch,
  onOpenHelp,
  onSignOut,
}: {
  visible: boolean;
  user: AuthUser | null;
  avatar: StudioAvatar;
  /** Defaults to sitting just under the Studio header. */
  topOffset?: number;
  onClose: () => void;
  onOpenProfile: () => void;
  onOpenNotifications: () => void;
  onOpenSearch: () => void;
  onOpenHelp: () => void;
  onSignOut: () => void;
}) {
  const { scheme, theme } = useTheme();
  useAndroidOverlaySystemBars(visible, scheme, 'studio-profile-menu');
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  /*
   * The header is a fixed 68pt below the safe area on every Studio screen, so
   * the menu can place itself rather than making each caller pass the same
   * number — which is the sort of duplication that quietly drifts apart.
   */
  const topOffset = topOffsetProp ?? insets.top + STUDIO_HEADER_HEIGHT;
  const displayName = getDisplayName(user);
  const handle = user?.username ? `@${user.username}` : null;
  // Shared with the catalog header's profile menu so the two match. See
  // `getProfileMenuWidth`.
  const menuWidth = getProfileMenuWidth(width);
  const maxHeight = Math.max(260, height - topOffset - tokens.spacing.lg);
  const commerce = useBrandCommerceAccess();
  const [storeQrVisible, setStoreQrVisible] = useState(false);
  const storeQrTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (storeQrTimerRef.current) clearTimeout(storeQrTimerRef.current);
  }, []);
  const openStoreQr = () => {
    if (storeQrTimerRef.current) clearTimeout(storeQrTimerRef.current);
    storeQrTimerRef.current = setTimeout(() => setStoreQrVisible(true), MENU_EXIT_MS);
  };
  const storefrontUrl = `${env.webAppUrl}/brand/${user?.username || ''}`;
  const items: StudioMenuItem[] = [
    ...(commerce?.data?.canUpgrade
      ? [
          {
            key: 'upgrade',
            emoji: '⚡',
            label: 'Upgrade',
            onPress: () => drillDownPush('/settings/subscriptions' as any),
          },
        ]
      : []),
    {
      key: 'search',
      emoji: '🔍',
      icon: 'search',
      label: 'Search',
      onPress: onOpenSearch,
    },
    {
      key: 'store-qr',
      emoji: '🪪',
      label: 'Store QR code',
      onPress: openStoreQr,
    },
    {
      key: 'profile',
      emoji: '👤',
      icon: 'me',
      label: 'Profile',
      onPress: onOpenProfile,
    },
    {
      key: 'notifications',
      emoji: '🔔',
      label: 'Notifications',
      onPress: onOpenNotifications,
    },
    {
      key: 'help',
      emoji: '🆘',
      label: 'Help',
      onPress: onOpenHelp,
    },
    {
      key: 'sign-out',
      emoji: '↩️',
      label: 'Sign out',
      tone: 'danger' as const,
      onPress: onSignOut,
    },
  ];

  return (
    <>
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose}>
          <View style={styles.menuBackdrop} />
        </Pressable>
        <View style={[styles.menuWrap, { top: topOffset, width: menuWidth }]} pointerEvents="box-none">
          <View style={[styles.menuPanel, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <View style={[styles.menuIdentity, { borderBottomColor: theme.colors.border }]}>
              <View style={[styles.menuAvatar, { backgroundColor: theme.colors.primarySoft }]}>
                <StudioAvatarImage avatar={avatar} size={44} />
              </View>
              <View style={styles.menuIdentityText}>
                <AppText variant="bodyBold" numberOfLines={2} ellipsizeMode="tail">
                  {displayName}
                </AppText>
                {handle ? (
                  <AppText variant="caption" tone="muted" numberOfLines={1} ellipsizeMode="tail">
                    {handle}
                  </AppText>
                ) : null}
              </View>
            </View>
            <ScrollView
              style={{ maxHeight }}
              bounces={false}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.menuContent}
            >
              {items.map((item) => (
                <Pressable
                  key={item.key}
                  onPress={() => {
                    item.onPress();
                    onClose();
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.menuItem,
                    { borderBottomColor: theme.colors.border },
                    pressed ? styles.pressed : null,
                  ]}
                >
                  {item.icon ? (
                    <AruIcon name={item.icon} size={18} />
                  ) : (
                    <AppText variant="subtitle">{item.emoji}</AppText>
                  )}
                  <View style={styles.menuItemText}>
                    <AppText
                      variant="bodyBold"
                      tone={item.tone === 'danger' ? 'danger' : 'default'}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {item.label}
                    </AppText>
                  </View>
                  {item.key !== 'sign-out' ? (
                    <AppText variant="subtitle" tone="muted">
                      ›
                    </AppText>
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </View>
    </Modal>
    <AppQrSheet
      visible={storeQrVisible}
      onClose={() => setStoreQrVisible(false)}
      title={`${displayName} Storefront QR`}
      subtitle="Share your store with customers anywhere"
      qrValue={storefrontUrl}
      displayUrl={storefrontUrl}
      username={user?.username}
    />
    </>
  );
}



/**
 * Everything a Studio screen needs to show the profile header, in one call.
 *
 * The destinations behind this menu are the same wherever it is opened from, so
 * they live here rather than being re-declared per screen — that duplication is
 * how Finance and Staff ended up with no menu at all. A screen that needs
 * different behaviour for one entry overrides just that one.
 */
export function useStudioProfileMenu(overrides?: {
  onOpenSearch?: () => void;
}) {
  const { user, status, signOut } = useAuth();
  const avatar = useStudioProfileAvatar(status === 'authenticated' ? user : null);
  const [visible, setVisible] = useState(false);

  const hasBrandWorkspace = Boolean(getActiveBrandId(user));

  const close = useCallback(() => setVisible(false), []);
  const open = useCallback(() => setVisible(true), []);

  const openProfile = useCallback(() => {
    setVisible(false);
    drillDownPush((hasBrandWorkspace ? '/catalog' : '/(tabs)/me') as any);
  }, [hasBrandWorkspace]);

  const openNotifications = useCallback(() => {
    setVisible(false);
    drillDownPush('/notifications' as any);
  }, []);

  const overrideSearch = overrides?.onOpenSearch;
  const openSearch = useCallback(() => {
    setVisible(false);
    if (overrideSearch) {
      overrideSearch();
      return;
    }
    drillDownPush('/search' as any);
  }, [overrideSearch]);

  const openHelp = useCallback(() => {
    setVisible(false);
    drillDownPush('/settings/help' as any);
  }, []);

  const handleSignOut = useCallback(() => {
    setVisible(false);
    void signOut();
    // A Studio-only route cannot render a useful guest state. Leave the warm
    // WebView behind immediately and land on the guest Runway.
    router.replace('/(tabs)' as never);
  }, [signOut]);

  return {
    user,
    avatar,
    visible,
    open,
    close,
    openSearch,
    openProfile,
    openNotifications,
    openHelp,
    handleSignOut,
  };
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },

  headerAvatarButton: {
    width: 40,
    height: 40,
    flexShrink: 0,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  headerAvatarCompact: {
    width: 34,
    height: 34,
    borderRadius: 12,
  },


  avatarInitialsBg: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  pressed: {
    opacity: 0.78,
  },

  menuBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: tokens.scrim(0.16),
  },

  menuWrap: {
    position: 'absolute',
    right: tokens.spacing.lg,
    alignItems: 'stretch',
  },

  menuPanel: {
    borderRadius: tokens.radius.xl,
    borderWidth: 2,
    overflow: 'hidden',
    shadowColor: tokens.colors.dark,
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 16,
  },

  menuIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    padding: tokens.spacing.md,
    borderBottomWidth: 2,
  },

  menuAvatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },


  menuIdentityText: {
    flex: 1,
    minWidth: 0,
  },

  menuContent: {
    paddingVertical: tokens.spacing.xs,
  },

  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
    borderBottomWidth: 2,
  },

  menuItemText: {
    flex: 1,
    minWidth: 0,
  },
});
