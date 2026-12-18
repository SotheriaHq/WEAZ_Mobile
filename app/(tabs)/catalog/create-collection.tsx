import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { withSignedInScreen } from '@/src/auth/SignedInScreenGuard';

import { drillDownPush } from '@/src/utils/mobileNavigation';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppBackButton } from '@/components/ui/AppBackButton';
import { AppText } from '@/components/ui/AppText';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { KeyboardAwareFormScroll } from '@/components/ui/KeyboardAwareFormScroll';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/src/auth/AuthContext';
import { getApiSessionScope } from '@/src/api/httpClient';
import { brandApi } from '@/src/api/BrandApi';
import { tokens } from '@/src/styles/tokens';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';

export default withSignedInScreen(CreateCollectionScreen);

function CreateCollectionScreen() {
  const { theme } = useTheme();
  const { standardScreenBottomPadding } = useScreenChrome();
  const toast = useToast();

  const queryClient = useQueryClient();
  const { user } = useAuth();
  const inFlight = useRef(false);
  const draft = useRef<{ id: string; scope: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [loadError, setLoadError] = useState<string | null>(null);

  const [requiresReconciliation, setRequiresReconciliation] = useState(false);
  const canSave = title.trim().length > 0 && !saving && !requiresReconciliation;

  const openDrafts = (ownerId = user?.id) => {
    if (ownerId) void queryClient.invalidateQueries({
      queryKey: ['brand', 'collections', ownerId], refetchType: 'all',
    }).catch(() => undefined);
    router.replace({ pathname: '/catalog', params: { tab: 'Collections', visibility: 'Drafts' } });
  };

  const openStudioBuilder = () => {
    drillDownPush({ pathname: '/studio/webview', params: { routeKey: 'createCollection' } } as any);
  };

  const handleCreate = async () => {
    if (!canSave || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setLoadError(null);
    const scope = getApiSessionScope();
    const payload = { title: title.trim(), description: description.trim() || undefined, visibility };
    try {
      if (draft.current && draft.current.scope !== scope) {
        setRequiresReconciliation(true);
        setLoadError('Your sign-in changed. Open Drafts to check what was saved.');
        return;
      }
      if (!draft.current) {
        const id = await brandApi.initializeCollectionDraft(payload);
        draft.current = { id, scope };
      }
      if (scope !== getApiSessionScope()) return;
      const saved = await brandApi.finalizeCollectionDraft(draft.current.id, payload);
      if (scope !== getApiSessionScope()) return;
      if (!saved?.id) throw new Error('Collection draft was not confirmed.');
      toast.success('Collection draft saved.');
      const ownerId = (saved as { ownerId?: string }).ownerId ?? user?.id;
      openDrafts(ownerId);
    } catch (error: unknown) {
      if (scope !== getApiSessionScope()) return;
      const status = (error as { response?: { status?: number } } | null)?.response?.status;
      if (draft.current) {
        setLoadError('The draft was created but could not finish saving. Retry this draft or open Drafts.');
      } else if (!status || status >= 500 || status === 408 || status === 409) {
        setRequiresReconciliation(true);
        setLoadError('We could not confirm whether the draft was created. Check Drafts before starting again.');
      } else {
        setLoadError(status === 403
          ? 'Check your brand access and email verification before creating a collection.'
          : 'The draft could not be created. Check your details and try again.');
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <KeyboardAwareFormScroll contentContainerStyle={[styles.content, { paddingBottom: standardScreenBottomPadding }]}>
        <View style={styles.headerRow}>
          <AppBackButton emoji={'\u{1F448}'} fallbackHref="/catalog" />
          <View style={styles.headerText}>
            <AppText variant="title">Create Collection</AppText>
            <AppText variant="body" tone="muted">
              Group products for a drop, edit product membership in Studio, or save a quick draft here.
            </AppText>
          </View>
        </View>

          <View style={styles.formSurface}>
            <Button
              title="Open Studio Builder"
              variant="secondary"
              fullWidth
              onPress={openStudioBuilder}
              style={styles.studioButton}
            />

            <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

            <AppText variant="subtitle">Quick draft</AppText>
            <AppText variant="body" tone="muted">
              Use this lightweight native form when you only need the collection shell.
            </AppText>

            {loadError ? (
              <AppText variant="captionBold" tone="danger" style={styles.statusText}>
                {loadError}
              </AppText>
            ) : null}

            {loadError ? <Button title="Open Drafts" variant="outline" onPress={() => openDrafts()} /> : null}

            <Input
              label="Title"
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Summer Capsule 2026"
              containerStyle={styles.fieldWrap}
            />

            <Input
              label="Description"
              value={description}
              onChangeText={setDescription}
              placeholder="What this collection is about"
              multiline
              containerStyle={styles.fieldWrap}
            />

            <View style={styles.visibilityRow}>
              <VisibilityOption
                label="Public"
                selected={visibility === 'PUBLIC'}
                onPress={() => setVisibility('PUBLIC')}
              />
              <VisibilityOption
                label="Private"
                selected={visibility === 'PRIVATE'}
                onPress={() => setVisibility('PRIVATE')}
              />
            </View>

            <View style={styles.actions}>
              <View style={styles.actionButton}>
                <Button title="Cancel" variant="outline" fullWidth onPress={() => router.back()} />
              </View>
              <View style={styles.actionButton}>
                <Button title={draft.current ? 'Retry save' : 'Create'} variant="brand" fullWidth onPress={handleCreate} disabled={!canSave} loading={saving} />
              </View>
            </View>
          </View>
      </KeyboardAwareFormScroll>
    </SafeAreaView>
  );
}

function VisibilityOption({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.visibilityButton,
        {
          borderColor: 'transparent',
          backgroundColor: 'transparent',
          opacity: pressed ? 0.78 : 1,
        },
      ]}
    >
      <LiquidGlassFill glassRole={selected ? 'brandSoft' : 'control'} inset={2} borderRadius={tokens.radius.md} />
      <AppText variant="smallBold" tone={selected ? 'primary' : 'default'}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingHorizontal: tokens.spacing.lg,
    paddingBottom: tokens.spacing.xl,
    paddingTop: tokens.spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.md,
  },
  headerText: {
    flex: 1,
    gap: tokens.spacing.xs,
    minWidth: 0,
  },
  skeletonWrap: {
    marginTop: tokens.spacing.xl,
  },
  skeletonTextWrap: {
    marginTop: tokens.spacing.lg,
  },
  skeletonCard: {
    marginTop: tokens.spacing.xl2,
  },
  formSurface: {
    marginTop: tokens.spacing.xl,
    gap: tokens.spacing.md,
  },
  studioButton: {
    marginTop: tokens.spacing.xs,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: tokens.spacing.sm,
  },
  statusText: {
    marginTop: tokens.spacing.xs,
  },
  fieldWrap: {
    marginTop: tokens.spacing.xs,
  },
  visibilityRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  visibilityButton: {
    overflow: 'hidden',
    flex: 1,
    minHeight: tokens.button.md.height,
    borderRadius: tokens.radius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  actionButton: {
    flex: 1,
  },
});
