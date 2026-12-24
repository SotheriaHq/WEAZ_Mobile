import React from 'react';
import { formatMoney } from '@/src/utils/money';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { AppBackButton } from '@/components/ui/AppBackButton';
import { AppLoaderScreen } from '@/components/ui/AppLoader';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { useDesignEditor } from '@/src/features/design-editor/DesignEditorProvider';
import { DesignMediaGallery } from '@/src/features/design-editor/DesignMediaGallery';
import { DesignMediaStrip } from '@/src/features/design-editor/DesignMediaStrip';
import {
  DESIGN_FIT_PREFERENCE_LABELS,
  DESIGN_TARGET_AGE_LABELS,
  DESIGN_VISIBILITY_LABELS,
  getMediaViewSlotLabel,
} from '@/src/features/design-editor/designCreationRules';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useAndroidOverlaySystemBars } from '@/src/system/AndroidSystemBars';
import { ReviewFeedbackCard } from '@/components/content-review/ReviewFeedbackCard';
import {
  statusMayCarryFeedback,
  submitLabelFor,
  useReviewFeedback,
} from '@/src/features/content-review/reviewFeedback';
import {
  getAudienceLabel,
  getDiscoveryDimensionSortIndex,
  isLegacyDiscoveryDimensionSlug,
  normalizeHashtagLabel,
} from '@/src/utils/creatorMetadata';

function SummaryRow({ label, value, isPrice = false }: { label: string; value: string; isPrice?: boolean }) {
  return (
    <View style={styles.summaryRow}>
      <View style={styles.summaryLabelColumn}>
        <AppText variant="captionBold" tone="muted">{label}</AppText>
      </View>
      <AppText variant={isPrice ? 'moneySmall' : 'bodyBold'} tone={isPrice ? 'itemPrice' : 'default'} style={styles.summaryValue}>{value}</AppText>
    </View>
  );
}

function formatAmount(value: string) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || value.trim().length === 0) return null;
  return formatMoney(parsed);
}

function formatPriceRange(minPrice: string, maxPrice: string) {
  const min = formatAmount(minPrice);
  const max = formatAmount(maxPrice);

  if (min && max) return `${min} - ${max}`;
  if (min) return `From ${min}`;
  if (max) return `Up to ${max}`;
  return 'Not set';
}

function toPrettyLabel(value: string) {
  return value
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export default function CreateDesignPreviewScreen() {
  const {
    booting,
    form,
    assets,
    coverAssetId,
    setCoverAssetId,
    tags,
    save,
    saveState,
    canSaveDraft,
    canPublish,
    storeCustomOrdersAllowed,
    activeDesignId,
    activeDesignStatus,
    isDraft,
    deleteDraft,
    selectedCategory,
    subCategories,
    filterDimensions,
    filterSelection,
    customMeasurementKeys,
  } = useDesignEditor();
  const { scheme, theme } = useTheme();
  const insets = useSafeAreaInsets();
  // A design the reviewer sent back: show their notes here too, and name the
  // button for what it does — "Create" read as making a new design.
  const reviewFeedback = useReviewFeedback({ designId: activeDesignId, status: activeDesignStatus });
  const resubmitting = statusMayCarryFeedback(activeDesignStatus);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deletePhrase, setDeletePhrase] = React.useState('');
  // Index of the photo open in the full-screen gallery, or null when closed.
  const [galleryIndex, setGalleryIndex] = React.useState<number | null>(null);

  const subCategory = subCategories.find((entry) => entry.id === form.subCategoryId) ?? null;
  const categorySummary = form.pendingCategoryProposal?.name ?? selectedCategory?.name ?? 'Not selected';
  const garmentTypeSummary = form.pendingCategoryProposal?.garmentTypeName ?? subCategory?.name ?? 'Not selected';
  const discoveryDimensions = React.useMemo(
    () =>
      [...filterDimensions]
        .filter(
          (dimension) =>
            (dimension.appliesTo.includes('DESIGN') || dimension.appliesTo.includes('COLLECTION')) &&
            !isLegacyDiscoveryDimensionSlug(dimension.slug),
        )
        .sort((a, b) => {
          const orderDelta = getDiscoveryDimensionSortIndex(a.slug) - getDiscoveryDimensionSortIndex(b.slug);
          return orderDelta || a.name.localeCompare(b.name);
        }),
    [filterDimensions],
  );
  const discoveryCounts = React.useMemo(
    () =>
      discoveryDimensions.reduce(
        (acc, dimension) => {
          const count = filterSelection[dimension.id]?.length ?? 0;
          if (dimension.slug === 'heritage') {
            acc.heritage += count;
          } else if (dimension.slug === 'occasion') {
            acc.occasion += count;
          } else {
            acc.style += count;
          }
          acc.total += count;
          return acc;
        },
        { style: 0, heritage: 0, occasion: 0, total: 0 },
      ),
    [discoveryDimensions, filterSelection],
  );
  const isSaving = Boolean(saveState.action);
  const canDelete = deletePhrase === 'DELETE' && !isSaving;
  useAndroidOverlaySystemBars(deleteOpen, scheme, 'create-design-delete');

  if (booting) {
    return <AppLoaderScreen message="Loading preview" />;
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <View style={styles.header}>
        <AppBackButton fallbackHref="/catalog/create-design/composer" />
        <View style={styles.headerCopy}>
          <AppText variant="title">Preview</AppText>
          <AppText variant="captionRegular" tone="muted">
            Review before saving or creating.
          </AppText>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {assets.length > 0 ? (
          <View style={styles.mediaSection}>
            <View style={styles.mediaHeader}>
              <AppText variant="bodyBold">Photos</AppText>
              <AppText variant="captionRegular" tone="muted">
                Tap a photo to view it full screen.
              </AppText>
            </View>
            {/* The same strip the composer shows after picking — this screen
                adds the full-screen gallery and leaves editing to the composer. */}
            <DesignMediaStrip
              assets={assets}
              coverAssetId={coverAssetId}
              onSetCover={setCoverAssetId}
              onOpen={setGalleryIndex}
            />
          </View>
        ) : (
          <View style={[styles.heroImage, styles.heroFallback, { backgroundColor: theme.colors.surfaceCard }]}>
            <AppText variant="display">🖼️</AppText>
          </View>
        )}

        <DesignMediaGallery
          visible={galleryIndex !== null}
          assets={assets}
          initialIndex={galleryIndex ?? 0}
          coverAssetId={coverAssetId}
          onSetCover={setCoverAssetId}
          onClose={() => setGalleryIndex(null)}
        />

        <Card padding="lg" style={styles.section}>
          <AppText variant="title">{form.title.trim() || 'Untitled design'}</AppText>
          <AppText variant="body" tone="muted">{form.description.trim() || 'No description yet.'}</AppText>
        </Card>

        <Card padding="lg" style={[styles.section, styles.receiptSection]}>
          <AppText variant="bodyBold">Details</AppText>
          <SummaryRow label="Who can see this?" value={DESIGN_VISIBILITY_LABELS[form.visibility]} />
          <SummaryRow label="What is it?" value={categorySummary} />
          <SummaryRow label="Garment type" value={garmentTypeSummary} />
          <SummaryRow label="Who is it for?" value={getAudienceLabel(form.audience)} />
          <SummaryRow label="Style details" value={discoveryCounts.style > 0 ? `${discoveryCounts.style} selected` : 'None'} />
          <SummaryRow label="Cultural vibe" value={discoveryCounts.heritage > 0 ? `${discoveryCounts.heritage} selected` : 'None'} />
          <SummaryRow label="Where would you wear it?" value={discoveryCounts.occasion > 0 ? `${discoveryCounts.occasion} selected` : 'None'} />
          <SummaryRow label="Fit" value={DESIGN_FIT_PREFERENCE_LABELS[form.fitPreference]} />
          <SummaryRow label="Age group" value={DESIGN_TARGET_AGE_LABELS[form.targetAgeGroup]} />
          <SummaryRow label="Custom orders" value="Made to order" />
          <SummaryRow label="Price" isPrice value={formatPriceRange(form.minPrice, form.maxPrice)} />
          <SummaryRow label="Assets" value={String(assets.length)} />
          <SummaryRow label="Metadata selected" value={discoveryCounts.total > 0 ? `${discoveryCounts.total} selected` : 'None'} />
        </Card>

        {tags.length > 0 ? (
          <Card padding="lg" style={styles.section}>
            <AppText variant="bodyBold">Hashtags</AppText>
            <View style={styles.tagsWrap}>
              {tags.map((tag) => (
                <Chip key={tag} label={normalizeHashtagLabel(tag)} readOnly />
              ))}
            </View>
          </Card>
        ) : null}

        {customMeasurementKeys.length > 0 ? (
          <Card padding="lg" style={styles.section}>
            <AppText variant="bodyBold">Custom order fields</AppText>
            <View style={styles.customFieldsWrap}>
              {customMeasurementKeys.map((key) => (
                <View
                  key={key}
                  style={[
                    styles.customFieldPill,
                    {
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceAlt,
                    },
                  ]}
                >
                  <AppText variant="captionBold" tone="secondary">
                    {toPrettyLabel(key)}
                  </AppText>
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        {/* Natural integrated action buttons at bottom of review */}
        <View
          style={[
            styles.footerActions,
            {
              paddingTop: tokens.spacing.md,
              paddingBottom: Math.max(insets.bottom + tokens.spacing.xl, tokens.spacing['2xl']),
            },
          ]}
        >
          {reviewFeedback ? <ReviewFeedbackCard feedback={reviewFeedback} /> : null}
          {!canSaveDraft ? (
            <AppText variant="captionRegular" tone="muted" style={styles.draftHelper}>
              Add a title to save this as a draft.
            </AppText>
          ) : (
            <AppText variant="captionRegular" tone="muted" style={styles.draftHelper}>
              {resubmitting
                ? 'Resubmitting sends your changes back for review. We’ll let you know the moment it’s live.'
                : 'Creating confirms these images belong to this design and match the selected views.'}
            </AppText>
          )}
          {storeCustomOrdersAllowed !== true ? <AppText variant="captionRegular" tone="muted" style={styles.draftHelper}>{storeCustomOrdersAllowed === false ? "Custom orders are disabled in Store Settings. Enable them to publish this design." : "Store custom-order settings could not be confirmed."}</AppText> : null}
          {/* Compact footer row: ← Edit | Save Draft | Create */}
          <View style={styles.actionRow}>
            <View style={styles.actionButton}>
              <Button
                title="← Edit"
                variant="neutralOutline"
                disabled={isSaving}
                onPress={() => router.replace('/catalog/create-design/composer' as any)}
                fullWidth
              />
            </View>
            <View style={styles.actionButton}>
              <Button
                title={saveState.action === 'draft' ? 'Saving…' : 'Save Draft'}
                variant="neutralOutline"
                loading={saveState.action === 'draft'}
                disabled={!canSaveDraft || isSaving}
                onPress={() => void save('draft')}
                fullWidth
              />
            </View>
            <View style={styles.actionButton}>
              <Button
                title={
                  saveState.action === 'publish'
                    ? resubmitting
                      ? 'Resubmitting…'
                      : 'Creating…'
                    : submitLabelFor(activeDesignStatus)
                }
                variant="brand"
                loading={saveState.action === 'publish'}
                disabled={!canPublish || isSaving}
                onPress={() => void save('publish')}
                fullWidth
              />
            </View>
          </View>
          {activeDesignId && isDraft ? (
            <Button title="Delete draft" variant="danger" onPress={() => setDeleteOpen(true)} fullWidth />
          ) : null}
        </View>
      </ScrollView>

      <AppBottomSheet
        visible={deleteOpen}
        title="Delete draft?"
        subtitle={
          form.title.trim()
            ? `This permanently deletes "${form.title.trim()}".`
            : 'This permanently deletes this draft.'
        }
        onClose={() => {
          setDeleteOpen(false);
          setDeletePhrase('');
        }}
        scrollable={false}
      >
        <View style={styles.deleteModalContent}>
          <AppText variant="captionRegular" tone="muted">
            To proceed, type <AppText variant="captionBold" tone="danger">DELETE</AppText> below.
          </AppText>
          <View
            style={[
              styles.deleteInputBox,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surfaceAlt,
              },
            ]}
          >
            <Input
              label="Confirmation code"
              hideLabel
              placeholder="Type DELETE to confirm"
              value={deletePhrase}
              onChangeText={setDeletePhrase}
              autoCapitalize="characters"
              autoCorrect={false}
              containerStyle={styles.deleteInputWrapper}
            />
          </View>
          <View style={styles.modalActions}>
            <Button
              title="Cancel"
              variant="neutralOutline"
              size="md"
              style={styles.modalActionButton}
              onPress={() => {
                setDeleteOpen(false);
                setDeletePhrase('');
              }}
            />
            <Button
              title="Delete draft"
              variant="danger"
              size="md"
              style={styles.modalActionButton}
              disabled={!canDelete}
              onPress={() => void deleteDraft()}
            />
          </View>
        </View>
      </AppBottomSheet>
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
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.lg,
    paddingBottom: tokens.spacing.md,
  },
  headerCopy: {
    flex: 1,
    gap: tokens.spacing.xs,
    minWidth: 0,
  },
  scroll: {
    flex: 1,
  },
  content: {
    gap: tokens.spacing.lg,
    paddingHorizontal: tokens.spacing.lg,
    paddingBottom: tokens.spacing.xl,
    paddingTop: tokens.spacing.sm,
  },
  assetStrip: {
    gap: tokens.spacing.sm,
    paddingRight: tokens.spacing.sm,
  },
  assetThumbWrap: {
    width: 108,
    gap: tokens.spacing.xs,
    borderRadius: tokens.radius.xl,
    padding: tokens.spacing.xs,
  },
  assetThumb: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: tokens.radius.lg,
  },
  assetThumbMeta: {
    gap: tokens.spacing.xs,
  },
  mediaSection: {
    gap: tokens.spacing.sm,
  },
  mediaHeader: {
    gap: tokens.spacing.xs,
  },
  heroImage: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: tokens.radius.xl,
  },
  heroBadge: {
    position: 'absolute',
    top: tokens.spacing.sm,
    left: tokens.spacing.sm,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
  },
  heroFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    gap: tokens.spacing.sm,
  },
  receiptSection: {
    gap: tokens.spacing.md,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.sm,
  },
  summaryLabelColumn: {
    width: 118,
    flexShrink: 0,
  },
  summaryValue: {
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
  },
  draftHelper: {
    textAlign: 'center',
  },
  footerActions: {
    gap: tokens.spacing.sm,
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
    paddingTop: tokens.spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: tokens.spacing.md,
    alignItems: 'stretch',
  },
  actionButton: {
    flex: 1,
  },
  deleteModalContent: {
    gap: tokens.spacing.md,
    paddingTop: tokens.spacing.xs,
  },
  deleteInputWrapper: {
    width: '100%',
  },
  deleteInputBox: {
    borderRadius: tokens.radius.md,
    borderWidth: 2,
    overflow: 'hidden',
  },
  modalActions: {
    flexDirection: 'row',
    gap: tokens.spacing.md,
    paddingTop: tokens.spacing.xs,
  },
  modalActionButton: {
    flex: 1,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  customFieldsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  customFieldPill: {
    borderRadius: tokens.radius.full,
    borderWidth: 2,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.xs,
    minHeight: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
