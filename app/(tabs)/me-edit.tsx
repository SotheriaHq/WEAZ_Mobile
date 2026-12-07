import { useScopedMediaPicker } from '@/src/hooks/useScopedMediaPicker';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { KeyboardAwareFormScroll } from '@/components/ui/KeyboardAwareFormScroll';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useNavigation } from 'expo-router';
import type { CountryCode } from 'libphonenumber-js';

import { ProfileApi, type UserProfile } from '@/src/api/ProfileApi';
import { useAuth, type AuthUser } from '@/src/auth/AuthContext';
import { useResolvedImageUri } from '@/src/hooks/useResolvedImageUri';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { getFriendlyErrorMessage } from '@/src/utils/errorMessage';
import { getAvatarFallback, resolveProfileImageSource } from '@/src/utils/profileImage';
import { compressPickedImage } from '@/src/utils/imageCompression';
import {
  MOBILE_UPLOAD_POLICIES,
  getMobileUploadValidationMessage,
  assertValidPickedUploadAsset,
} from '@/src/utils/uploadValidation';
import { AppText } from '@/components/ui/AppText';
import { AppBackButton } from '@/components/ui/AppBackButton';
import { Input } from '@/components/ui/Input';
import { LocationCascadeFields } from '@/components/forms/LocationCascadeFields';
import { PhoneNumberField } from '@/components/forms/PhoneNumberField';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { iso2ForCountryName } from '@/src/utils/phoneCountries';
import { StableImage } from '@/components/ui/StableImage';
import { tokens } from '@/src/styles/tokens';
import { readWarmScreenState } from '@/src/state/screenWarmState';
import { backOrNavigate, topLevelNavigate } from '@/src/utils/mobileNavigation';
import { MuseLoader } from '@/components/ui/MuseLoader';

const ALLOWED_RETURN_HREFS = new Set(['/settings', '/(tabs)/me']);

function resolveReturnHref(value: string | string[] | undefined): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  const trimmed = String(candidate ?? '').trim();
  return ALLOWED_RETURN_HREFS.has(trimmed) ? trimmed : null;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

type ProfileFormState = {
  firstName: string;
  lastName: string;
  username: string;
  phoneNumber: string;
  address: string;
  country: string;
  state: string;
  city: string;
};

type WarmProfileState = {
  profile: UserProfile | null;
};

function toForm(profile: UserProfile | null, user: AuthUser | null): ProfileFormState {
  return {
    firstName: profile?.firstName ?? user?.firstName ?? '',
    lastName: profile?.lastName ?? user?.lastName ?? '',
    username: profile?.username ?? user?.username ?? '',
    phoneNumber: user?.phoneNumber ?? '',
    address: profile?.address ?? '',
    country: profile?.country ?? '',
    state: profile?.state ?? '',
    city: profile?.city ?? '',
  };
}

function normalized(value: string): string {
  return value.trim();
}

function formsEqual(a: ProfileFormState, b: ProfileFormState): boolean {
  return (
    normalized(a.firstName) === normalized(b.firstName) &&
    normalized(a.lastName) === normalized(b.lastName) &&
    normalized(a.username) === normalized(b.username) &&
    normalized(a.phoneNumber) === normalized(b.phoneNumber) &&
    normalized(a.address) === normalized(b.address) &&
    normalized(a.country) === normalized(b.country) &&
    normalized(a.state) === normalized(b.state) &&
    normalized(a.city) === normalized(b.city)
  );
}

function statusLabel(state: SaveState, savedAt: Date | null, error: string | null): string | null {
  if (state === 'saving') return 'Saving changes';
  if (state === 'error') return error ?? 'Could not save changes. Fix the issue before leaving.';
  if (state === 'saved' && savedAt) {
    return `Saved ${savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  return null;
}

export default function MeEditScreen() {
  const { user, updateUser } = useAuth();
  const { theme } = useTheme();
  const { standardScreenBottomPadding } = useScreenChrome();
  const toast = useToast();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ from?: string | string[] }>();
  const returnHref = useMemo(() => resolveReturnHref(params.from), [params.from]);

  const initialProfile = useMemo(
    () =>
      user?.id
        ? readWarmScreenState<WarmProfileState>(`me:v2:${user.id}`)?.profile ?? null
        : null,
    [user?.id],
  );
  const initialForm = useMemo(() => toForm(initialProfile, user), [initialProfile, user]);
  const [profile, setProfile] = useState<UserProfile | null>(initialProfile);
  const [form, setForm] = useState<ProfileFormState>(initialForm);
  const [baseline, setBaseline] = useState<ProfileFormState>(initialForm);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [isHydrating, setIsHydrating] = useState(!initialProfile);

  const latestFormRef = useRef<ProfileFormState | null>(null);
  const pendingChangesRef = useRef(false);
  const hasUserEditedRef = useRef(false);
  const isNavigatingAwayRef = useRef(false);

  const hasPendingChanges = useMemo(() => {
    return !formsEqual(form, baseline);
  }, [baseline, form]);

  useEffect(() => {
    latestFormRef.current = form;
  }, [form]);

  useEffect(() => {
    pendingChangesRef.current = hasPendingChanges;
  }, [hasPendingChanges]);

  const loadProfile = useCallback(async () => {
    try {
      const data = await ProfileApi.getMe();
      if (!data) return;
      const nextForm = toForm(data, user);
      setProfile(data);
      if (!hasUserEditedRef.current) {
        setForm(nextForm);
        setBaseline(nextForm);
        setSaveState('idle');
      }
    } catch {
      // Auth/warm data keeps the editor usable while the profile request degrades.
    } finally {
      setIsHydrating(false);
    }
  }, [user]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const persistDraft = useCallback(
    async (draft: ProfileFormState) => {
      if (formsEqual(draft, baseline)) return true;

      const resolvedFirstName = draft.firstName.trim() || baseline.firstName.trim() || profile?.firstName.trim() || user?.firstName?.trim();
      const resolvedLastName = draft.lastName.trim() || baseline.lastName.trim() || profile?.lastName.trim() || user?.lastName?.trim();
      const username =
        draft.username.trim() || profile?.username.trim() || user?.username?.trim();

      if (!resolvedFirstName || !resolvedLastName || !username) {
        setSaveState('error');
        toast.error('First name, last name, and username are required.');
        return false;
      }

      const resolvedDraft: ProfileFormState = {
        ...draft,
        firstName: resolvedFirstName,
        lastName: resolvedLastName,
        username,
      };

      setSaveState('saving');
      try {
        const updated = await ProfileApi.updateProfile({
          firstName: resolvedFirstName,
          lastName: resolvedLastName,
          username,
          address: draft.address.trim(),
          country: draft.country.trim(),
          state: draft.state.trim(),
          city: draft.city.trim(),
          phoneNumber: draft.phoneNumber.trim() || undefined,
        });
        if (!updated) {
          setSaveState('error');
          toast.error('Your profile did not save. Please try again.');
          return false;
        }

        setProfile(updated);
        setBaseline(resolvedDraft);
        setSaveState('saved');
        setLastSavedAt(new Date());
        updateUser({
          firstName: updated.firstName,
          lastName: updated.lastName,
          username: updated.username,
          phoneNumber: draft.phoneNumber.trim() || null,
          profileImage: updated.profileImage,
          profileImageId: updated.profileImageId,
          profileImageFile: updated.profileImageFile,
        }, 'tabs/me-edit');
        return true;
      } catch (error) {
        setSaveState('error');
        const reason = getFriendlyErrorMessage(error, 'Failed to save your profile changes.');
        setSaveError(reason);
        toast.error(reason);
        return false;
      }
    },
    [baseline, profile, toast, updateUser, user?.firstName, user?.lastName, user?.username],
  );

  useFocusEffect(
    useCallback(() => {
      isNavigatingAwayRef.current = false;
      return () => {
        isNavigatingAwayRef.current = false;
      };
    }, [])
  );

  const persistOnExit = useCallback(async () => {
    if (!pendingChangesRef.current || !latestFormRef.current) {
      return true;
    }
    setSaveState('saving');
    return persistDraft(latestFormRef.current);
  }, [persistDraft]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (isNavigatingAwayRef.current) {
        return;
      }

      const isPop =
        event.data.action.type === 'POP' || event.data.action.type === 'GO_BACK';
      const hasPendingWork = Boolean(
        pendingChangesRef.current && latestFormRef.current,
      );
      const mustRedirect = Boolean(returnHref && isPop);

      if (!hasPendingWork && !mustRedirect) {
        return;
      }

      event.preventDefault();
      isNavigatingAwayRef.current = true;

      void persistOnExit().then((didSave) => {
        if (!didSave) {
          isNavigatingAwayRef.current = false;
          return;
        }
        if (mustRedirect) {
          try {
            (navigation as any).navigate('me');
          } catch {}
          if (router.canGoBack()) {
            router.back();
          } else {
            topLevelNavigate(returnHref as never);
          }
          return;
        }
        navigation.dispatch(event.data.action);
      });
    });

    return unsubscribe;
  }, [navigation, persistOnExit, returnHref]);

  const handleBack = useCallback(async () => {
    if (isNavigatingAwayRef.current) {
      return;
    }

    isNavigatingAwayRef.current = true;
    const didSave = await persistOnExit();
    if (!didSave) {
      isNavigatingAwayRef.current = false;
      return;
    }
    if (returnHref) {
      try {
        (navigation as any).navigate('me');
      } catch {}
      if (router.canGoBack()) {
        router.back();
      } else {
        topLevelNavigate(returnHref as never);
      }
      return;
    }
    backOrNavigate('/(tabs)/me');
  }, [navigation, persistOnExit, returnHref]);

  const { pick: pickScoped } = useScopedMediaPicker({ actorId: user?.id, flowId: 'me-edit-avatar', subjectId: user?.id });

  const handlePickAvatar = useCallback(async () => {
    const result = await pickScoped({ source: 'library', options: {
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
      base64: false,
    } });

    if (result.status !== 'success' || !result.assets[0]) {
      return;
    }

    const raw = result.assets[0];
    let asset = { uri: raw.uri, fileName: raw.fileName, mimeType: raw.mimeType ?? 'image/jpeg' };
    try {
      const compressed = await compressPickedImage(
        raw.uri, raw.width ?? 0, raw.height ?? 0, raw.fileName, 'profileImage', { mimeType: raw.mimeType, fileSize: raw.fileSize },
      );
      asset = { uri: compressed.uri, fileName: compressed.fileName, mimeType: compressed.mimeType };
    } catch {
      // compression failed — validate original (enforces the actual upload limit)
    }

    if (!result.isCurrent()) return;

    try {
      assertValidPickedUploadAsset(
        { uri: asset.uri, fileName: asset.fileName, mimeType: asset.mimeType },
        MOBILE_UPLOAD_POLICIES.profileImage,
      );
    } catch (validationError) {
      toast.error(getMobileUploadValidationMessage(validationError));
      return;
    }

    const formData = new FormData();
    formData.append('file', {
      uri: asset.uri,
      name: asset.fileName ?? 'profile.jpg',
      type: asset.mimeType,
    } as any);

    setSaveState('saving');
    try {
      const uploaded = await ProfileApi.uploadProfileImage(formData);
      if (!result.isCurrent()) return;
      if (!uploaded) {
        throw new Error('Upload failed');
      }

      setProfile((prev) =>
        prev
          ? {
              ...prev,
              profileImage: uploaded.url,
              profileImageId: uploaded.id,
              profileImageFile: { id: uploaded.id, url: uploaded.url, s3Url: uploaded.url },
            }
          : prev,
      );
      updateUser({
        profileImage: uploaded.url,
        profileImageId: uploaded.id,
        profileImageFile: { id: uploaded.id, url: uploaded.url, s3Url: uploaded.url },
      }, 'tabs/me-edit');
      setSaveState('saved');
      setLastSavedAt(new Date());
      toast.success('Profile image updated.');
    } catch {
      if (!result.isCurrent()) return;
      setSaveState('error');
      toast.error('Failed to update your profile image.');
    }
  }, [toast, updateUser, pickScoped]);

  const avatar = resolveProfileImageSource(profile ?? user ?? null);
  const avatarUri = useResolvedImageUri({ src: avatar.src, fileId: avatar.fileId, enabled: Boolean(profile || user) });
  const avatarFallback = getAvatarFallback(
    [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || user?.firstName || null,
    profile?.username ?? user?.username ?? null,
  );
  const statusTone =
    saveState === 'error' ? 'danger' : saveState === 'saving' ? 'warning' : 'muted';
  const currentStatusLabel = statusLabel(saveState, lastSavedAt, saveError);

  const updateField = useCallback((patch: Partial<ProfileFormState>) => {
    hasUserEditedRef.current = true;
    setForm((current) => ({ ...current, ...patch }));
  }, []);

  const [countryIso2, setCountryIso2] = useState<string | undefined>(undefined);
  const phoneCountry = useMemo(
    () =>
      (countryIso2 as CountryCode | undefined) ??
      iso2ForCountryName(form.country) ??
      ('NG' as CountryCode),
    [countryIso2, form.country],
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <View style={styles.header}>
        <AppBackButton onPress={handleBack} style={styles.backButton} />
        <View style={styles.headerTextWrap}>
          <AppText variant="title">Your bio</AppText>
          {currentStatusLabel ? (
            <View style={styles.statusRow}>
              {saveState === 'saving' ? (
                <MuseLoader size={20} />
              ) : null}
              <AppText variant="caption" tone={statusTone} style={styles.status}>
                {currentStatusLabel}
              </AppText>
            </View>
          ) : null}
        </View>
      </View>

      <KeyboardAwareFormScroll
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: standardScreenBottomPadding },
        ]}
      >
          <View style={styles.avatarSection}>
            <Pressable
              onPress={handlePickAvatar}
              style={({ pressed }) => [styles.avatarButton, pressed && styles.avatarPressed]}
              accessibilityRole="button"
              accessibilityLabel="Update profile image"
            >
              {avatarUri ? (
                <StableImage uri={avatarUri} containerStyle={styles.avatarImage} imageStyle={styles.avatarImage} />
              ) : (
                <View style={[styles.avatarFallback, { backgroundColor: theme.colors.primary + '1f' }]}>
                  <AppText variant="title" tone="primary">{avatarFallback}</AppText>
                </View>
              )}
              <View
                style={[
                  styles.avatarEditBadge,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <AppText variant="captionBold">✏️</AppText>
              </View>
            </Pressable>
          </View>

          <View style={[styles.formPanel, { backgroundColor: theme.colors.surfaceCard, ...tokens.elevation.sm }]}>
            <View style={[styles.fieldRow, styles.emailRow, { borderBottomColor: theme.colors.border }]}>
              <Input
                label="Email"
                value={user?.email ?? '—'}
                editable={false}
                placeholder="Email"
                containerStyle={styles.group}
                variant="bare"
              />
            </View>

            <View style={[styles.fieldRow, { borderBottomColor: theme.colors.border }]}>
            <Input
              label="First Name"
              value={form.firstName}
              onChangeText={(value) => updateField({ firstName: value })}
              placeholder="First name"
              containerStyle={styles.group}
              variant="bare"
            />
            </View>

            <View style={[styles.fieldRow, { borderBottomColor: theme.colors.border }]}>
            <Input
              label="Last Name"
              value={form.lastName}
              onChangeText={(value) => updateField({ lastName: value })}
              placeholder="Last name"
              containerStyle={styles.group}
              variant="bare"
            />
            </View>

            <View style={[styles.fieldRow, { borderBottomColor: theme.colors.border }]}>
            <Input
              label="Username"
              value={form.username}
              onChangeText={(value) => updateField({ username: value })}
              placeholder="username"
              autoCapitalize="none"
              autoCorrect={false}
              containerStyle={styles.group}
              variant="bare"
            />
            </View>

            <View style={[styles.fieldRow, { borderBottomColor: theme.colors.border }]}>
              <View style={styles.group}>
                <AppText variant="smallBold" tone="secondary" style={styles.fieldLabel}>
                  Phone number
                </AppText>
                {/*
                  The country code is part of the VALUE, not something to type.

                  This was a bare text input with a "+234 800 000 0000"
                  placeholder — so the dial code was a hint, every user outside
                  Nigeria had to know their own code, and a Nigerian typing the
                  number the way it is printed on their SIM pack (0803…) got no
                  warning about the trunk zero that has to be dropped once a
                  country code is attached. The picker seeds itself from the
                  country chosen just below, so most people never open it.
                */}
                <PhoneNumberField
                  label="Phone number"
                  value={form.phoneNumber}
                  onChange={(next) => updateField({ phoneNumber: next })}
                  defaultCountry={phoneCountry}
                  disabled={isHydrating}
                  variant="bare"
                  testID="me-edit-phone"
                />
              </View>
            </View>

            {/*
              Country / State / City-LGA / street address.

              There was ONE field here, labelled "Location", seeded from the
              server's composed display line. A shopper could type anything into
              it, nothing downstream could read it back, and the structured
              fields the web brand form has had for a long time simply did not
              exist on this screen.

              `renderField` supplies this panel's own divider rows so the picked
              fields sit in the same stack as the typed ones above rather than
              reading as a second form pasted underneath.
            */}
            <LocationCascadeFields
              value={{
                country: form.country,
                state: form.state,
                city: form.city,
                address: form.address,
              }}
              onChange={updateField}
              variant="bare"
              disabled={isHydrating}
              onCountryIso2Change={setCountryIso2}
              addressHelperText="Only you can see this. Hidden entirely when “Show my location” is off in Settings."
              renderField={(field, key) => (
                <View
                  style={[
                    styles.fieldRow,
                    key === 'address' ? styles.fieldRowLast : null,
                    { borderBottomColor: theme.colors.border },
                  ]}
                >
                  <View style={styles.group}>{field}</View>
                </View>
              )}
            />
          </View>
      </KeyboardAwareFormScroll>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.md,
    gap: tokens.spacing.md,
  },
  backButton: {
  },
  headerTextWrap: {
    flex: 1,
  },
  statusRow: {
    marginTop: tokens.spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  status: {
    flexShrink: 1,
  },
  content: {
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  avatarSection: {
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingVertical: tokens.spacing.md,
  },
  avatarButton: {
    width: 96,
    height: 96,
    position: 'relative',
  },
  avatarPressed: {
    opacity: 0.82,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarEditBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formPanel: {
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
  },
  fieldRow: {
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.sm,
    borderBottomWidth: 2,
  },
  fieldRowLast: {
    borderBottomWidth: 0,
  },
  fieldLabel: {
    marginBottom: tokens.spacing.sm,
    letterSpacing: 0,
    textTransform: 'none',
  },
  group: {
    width: '100%',
    gap: tokens.spacing.sm,
  },
  emailRow: {
    opacity: 0.72,
  },
});
