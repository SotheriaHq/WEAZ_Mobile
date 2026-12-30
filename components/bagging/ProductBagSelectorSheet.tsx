import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { AppText } from '@/components/ui/AppText';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { Button } from '@/components/ui/Button';
import { useMobileBagging } from '@/src/features/bagging/useMobileBagging';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { MobileStoreApi, type ProductBagStatus, type StoreProductVariant } from '@/src/api/StoreApi';
import { useToast } from '@/src/toast/ToastContext';
import { useAuth } from '@/src/auth/AuthContext';
import { captureBagSessionScope } from '@/src/features/bagging/bagSessionScope';
import { BAG_IT_LABEL } from '@/src/constants/bagging';
import { ProfileApi, type AutoSizeRecommendationMode, type SizeRecommendationResponse } from '@/src/api/ProfileApi';
import {
  buildSizeRecommendationSnapshot,
  canUseRecommendedSize,
  CONFIDENCE_LABELS,
  SIZING_REGION_LABELS,
} from '@/src/utils/sizeRecommendation';

type BagProductInput = {
  id: string;
  name?: string;
  selectedSize?: string | null;
  selectedColor?: string | null;
  quantity?: number;
};

type Props = {
  visible: boolean;
  product: BagProductInput | null;
  status: ProductBagStatus | null;
  onClose: () => void;
  onRequireFittings?: (product: BagProductInput, status: ProductBagStatus) => void;
  onRequireStaleConfirmation?: (product: BagProductInput, status: ProductBagStatus) => void;
};

export default function ProductBagSelectorSheet({
  visible,
  product,
  status,
  onClose,
  onRequireFittings,
  onRequireStaleConfirmation,
}: Props) {
  const { theme } = useTheme();
  const toast = useToast();
  const { status: authStatus, user } = useAuth();
  const renderScope = captureBagSessionScope(authStatus === 'authenticated' ? user?.id ?? null : null);
  const { addStandard, loadingByProductId } = useMobileBagging();
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [submissionUnconfirmed, setSubmissionUnconfirmed] = useState(false);
  const pendingSubmission = useRef(false);
  const submissionGeneration = useRef(0);
  const submissionOwnerRef=useRef('');
  const submissionOwner=JSON.stringify([visible, product?.id,renderScope.key]);
  submissionOwnerRef.current=submissionOwner;

  useEffect(() => {
    submissionGeneration.current += 1;
    setSubmissionUnconfirmed(false);
    return () => { submissionGeneration.current += 1; };
  }, [visible, product?.id,renderScope.key]);
  const [variants, setVariants] = useState<StoreProductVariant[]>([]);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [autoMode, setAutoMode] = useState<AutoSizeRecommendationMode | null>(null);
  const [recommendation, setRecommendation] = useState<SizeRecommendationResponse | null>(null);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [recommendationError, setRecommendationError] = useState<string | null>(null);
  const [sizeSelectionTouched, setSizeSelectionTouched] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const available = (preferred: string | null | undefined, fallback: string | null | undefined, options: string[] = []) =>
      preferred && options.includes(preferred) ? preferred : fallback && options.includes(fallback) ? fallback : null;
    const suppliedSize = available(product?.selectedSize, null, status?.standard.sizes);
    setSelectedSize(suppliedSize ?? available(null, status?.standard.selectedSize, status?.standard.sizes));
    setSelectedColor(available(product?.selectedColor, status?.standard.selectedColor, status?.standard.colors));
    setQuantity(1);
    setSelectionError(null);
    setRecommendation(null);
    setRecommendationError(null);
    setAutoMode(null);
    setSizeSelectionTouched(Boolean(suppliedSize));
    setWhyOpen(false);
  }, [product, status, visible,renderScope.key]);

  useEffect(() => {
    if (!visible || !product) {
      setVariants([]);
      return;
    }

    let active = true;
    const current=()=>active && renderScope.current();
    if(!current())return;
    void MobileStoreApi.getProductById(product.id,renderScope.config)
      .then((detail) => {
        if (current()) setVariants(Array.isArray(detail.variants) ? detail.variants : []);
      })
      .catch(() => {
        if (active) setVariants([]);
      });

    return () => {
      active = false;
    };
  }, [product, visible,renderScope.key]);

  useEffect(() => {
    if (!visible || !product || authStatus !== 'authenticated') {
      setAutoMode(null);
      setRecommendation(null);
      setRecommendationError(null);
      setRecommendationLoading(false);
      return;
    }
    let active = true;
    const current=()=>active && renderScope.current();
    if(!current())return;
    setRecommendationLoading(true);
    setRecommendationError(null);

    void Promise.all([
      ProfileApi.getSizeFit(renderScope.config).catch(() => null),
      MobileStoreApi.getProductSizeRecommendation(product.id,undefined,renderScope.config).catch((error) => {
        const statusCode = Number(error?.response?.status);
        if (statusCode === 404 || statusCode === 422) return null;
        throw error;
      }),
    ])
      .then(([profile, nextRecommendation]) => {
        if (!current()) return;
        setAutoMode(profile?.autoSizeRecommendation ?? null);
        setRecommendation(nextRecommendation);
      })
      .catch(() => {
        if (current()) setRecommendationError('Size recommendation is temporarily unavailable.');
      })
      .finally(() => {
        if (current()) setRecommendationLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authStatus, product, visible,renderScope.key]);

  const isLoading = submitting || Boolean(product && loadingByProductId[product.id]);
  const requiresSize = Boolean(status?.standard.requiresSize);
  const requiresColor = Boolean(status?.standard.requiresColor);

  const hasVariantMatrix = variants.length > 0;
  const sizeOptions = status?.standard.sizes ?? [];

  const variantIsAvailable = (variant: StoreProductVariant, size: string | null, color: string | null) => {
    if (Number(variant.stock ?? 0) <= 0) return false;
    if (size && variant.size && variant.size !== size) return false;
    if (color && variant.color && variant.color !== color) return false;
    return true;
  };

  const sizeIsDisabled = (size: string) =>
    hasVariantMatrix && !variants.some((variant) => variantIsAvailable(variant, size, selectedColor));

  const colorIsDisabled = (color: string) =>
    hasVariantMatrix && !variants.some((variant) => variantIsAvailable(variant, selectedSize, color));

  const selectedVariantValid = useMemo(() => {
    if (!hasVariantMatrix) return true;
    return variants.some((variant) => variantIsAvailable(variant, selectedSize, selectedColor));
  }, [hasVariantMatrix, selectedColor, selectedSize, variants]);

  useEffect(() => {
    if (!visible || !hasVariantMatrix || selectedVariantValid) return;
    if (selectedSize && !variants.some((variant) => variantIsAvailable(variant, selectedSize, null))) setSelectedSize(null);
    else if (selectedColor) setSelectedColor(null);
  }, [visible, hasVariantMatrix, selectedVariantValid, selectedSize, selectedColor, variants]);

  useEffect(() => {
    if (autoMode !== 'ON') return;
    if (sizeSelectionTouched) return;
    if (!canUseRecommendedSize(recommendation, sizeOptions)) return;
    if (!recommendation?.recommendedSize) return;
    setSelectedSize(recommendation.recommendedSize);
  }, [autoMode, recommendation, sizeOptions, sizeSelectionTouched]);

  const canSubmit = useMemo(() => {
    if (!product || !status?.standard.enabled || !renderScope.current() || authStatus!=='authenticated') return false;
    if (requiresSize && !selectedSize) return false;
    if (requiresColor && !selectedColor) return false;
    if (!selectedVariantValid) return false;
    return !isLoading && !submissionUnconfirmed;
  }, [isLoading, product, requiresColor, requiresSize, selectedColor, selectedSize, selectedVariantValid, status, submissionUnconfirmed, renderScope.key, authStatus]);

  const handleSubmit = async () => {
    if (!product || !status?.standard.enabled || isLoading || submissionUnconfirmed || pendingSubmission.current || authStatus!=='authenticated' || !renderScope.current()) return;
    if (requiresSize && !selectedSize) {
      setSelectionError('Select a size to continue.');
      return;
    }
    if (requiresColor && !selectedColor) {
      setSelectionError('Select a color to continue.');
      return;
    }
    if (!selectedVariantValid) {
      setSelectionError('This size and color combination is unavailable.');
      return;
    }
    if (status.custom.fittingState === 'MISSING' || status.custom.fittingState === 'PARTIAL') {
      onRequireFittings?.(product, status);
      return;
    }
    if (
      status.custom.requiresStaleConfirmation ||
      status.custom.freshnessState === 'STALE' ||
      status.custom.freshnessState === 'VERY_STALE'
    ) {
      onRequireStaleConfirmation?.(
        { ...product, selectedSize, selectedColor, quantity },
        status,
      );
      return;
    }

    const generation = submissionGeneration.current;
    const owner=submissionOwner;
    pendingSubmission.current = true;
    setSubmitting(true);
    try {
      await addStandard({
        productId: product.id,
        qty: quantity,
        size: selectedSize ?? undefined,
        color: selectedColor ?? undefined,
        sizeRecommendationSnapshot: buildSizeRecommendationSnapshot(recommendation, selectedSize),
      }, renderScope);
      if (!renderScope.current() || submissionGeneration.current !== generation || submissionOwnerRef.current!==owner) return;
      toast.success('Added to your bag');
      onClose();
    } catch (error) {
      if (!renderScope.current() || submissionGeneration.current !== generation || submissionOwnerRef.current!==owner) return;
      const message = error instanceof Error && error.message.trim()
        ? error.message
        : 'Unable to add this item with the selected options.';
      setSelectionError(message);
      setSubmissionUnconfirmed(true);
    } finally {
      pendingSubmission.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AppBottomSheet
      visible={visible}
      title={`Select options for ${product?.name || 'this item'}`}
      subtitle={status?.ui.disabledReason || 'Choose the right size and color before adding this item to your bag.'}
      onClose={onClose}
      showCloseButton
      onDone={handleSubmit}
      doneLabel={BAG_IT_LABEL}
      doneDisabled={!canSubmit}
      loading={isLoading}
    >
      <View style={styles.group}>
        <View
          style={[
            styles.recommendationCard,
            { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
          ]}
        >
          <AppText variant="caption" tone="muted">Recommended for you</AppText>
          {recommendationLoading ? (
            <AppText variant="body">Checking saved measurements...</AppText>
          ) : recommendation?.recommendedSize ? (
            <>
              <View style={styles.recommendationHeader}>
                <AppText variant="title">{recommendation.recommendedSize}</AppText>
                <AppText variant="caption" tone="muted">
                  {CONFIDENCE_LABELS[recommendation.confidenceLabel]}
                </AppText>
              </View>
              {recommendation.alternativeSize ? (
                <AppText variant="caption" tone="muted">Alternative: {recommendation.alternativeSize}</AppText>
              ) : null}
              {selectedSize && selectedSize !== recommendation.recommendedSize ? (
                <AppText variant="caption" tone="warning">
                  Your saved measurements suggest {recommendation.recommendedSize}, but you selected {selectedSize}.
                </AppText>
              ) : null}
              {recommendation.fallbackUsed ? (
                <AppText variant="caption" tone="muted">
                  This uses the best available fallback chart because this product does not have a more specific approved chart yet.
                </AppText>
              ) : null}
              {recommendation.selectedRegion === 'NG_WEST_AFRICA' ? (
                <AppText variant="caption" tone="muted">
                  Nigeria/West Africa support uses approved product, brand, regional, or mapped chart data where available.
                </AppText>
              ) : null}
              <View style={styles.recommendationActions}>
                {autoMode !== 'ON' && canUseRecommendedSize(recommendation, sizeOptions) ? (
                  <Button
                    title={`Use ${recommendation.recommendedSize}`}
                    size="sm"
                    variant="brand"
                    onPress={() => {
                      setSelectedSize(recommendation.recommendedSize);
                      setSizeSelectionTouched(true);
                    }}
                  />
                ) : null}
                <Button
                  title="Why this size?"
                  size="sm"
                  variant="secondary"
                  onPress={() => setWhyOpen((current) => !current)}
                />
              </View>
              {whyOpen ? (
                <View style={styles.whyBox}>
                  <AppText variant="caption" tone="muted">
                    Region: {SIZING_REGION_LABELS[recommendation.selectedRegion]}
                  </AppText>
                  {(recommendation.reasons.length ? recommendation.reasons : ['ARU compared your saved measurements with approved chart ranges.']).map((reason) => (
                    <AppText key={reason} variant="caption">- {reason}</AppText>
                  ))}
                  <AppText variant="caption" tone="muted">
                    Size charts are guides. Fit may vary by brand, fabric, and cut.
                  </AppText>
                </View>
              ) : null}
            </>
          ) : (
            <AppText variant="caption" tone={recommendationError ? 'warning' : 'muted'}>
              {recommendationError || 'Add your measurements to get size recommendations.'}
            </AppText>
          )}
        </View>

        {requiresSize ? (
          <View style={styles.section}>
            <AppText variant="subtitle">Size</AppText>
            <View style={styles.chipRow}>
              {status?.standard.sizes.length ? (
                status.standard.sizes.map((size) => {
                  const selected = selectedSize === size;
                  const disabled = sizeIsDisabled(size);
                  return (
                    <Pressable
                      key={size}
                      disabled={disabled}
                      accessibilityRole="button"
                      accessibilityState={{ selected, disabled }}
                      onPress={() => {
                        setSelectionError(null);
                        setSelectedSize(size);
                        setSizeSelectionTouched(true);
                      }}
                      style={[
                        styles.chip,
                        {
                          borderColor: 'transparent',
                          backgroundColor: 'transparent',
                          opacity: disabled ? 0.4 : 1,
                        },
                        selected && { transform: [{ scale: 1.04 }] },
                      ]}
                    >
                      <LiquidGlassFill glassRole="control" inset={2} borderRadius={tokens.radius.full} />
                      <AppText variant="caption" tone={selected ? 'default' : 'secondary'} numberOfLines={1}>
                        {size}
                      </AppText>
                    </Pressable>
                  );
                })
              ) : (
                <AppText variant="caption" tone="danger">No size options are available.</AppText>
              )}
            </View>
          </View>
        ) : null}

        {requiresColor ? (
          <View style={styles.section}>
            <AppText variant="subtitle">Color</AppText>
            <View style={styles.chipRow}>
              {status?.standard.colors.length ? (
                status.standard.colors.map((color) => {
                  const selected = selectedColor === color;
                  const disabled = colorIsDisabled(color);
                  return (
                    <Pressable
                      key={color}
                      disabled={disabled}
                      accessibilityRole="button"
                      accessibilityState={{ selected, disabled }}
                      onPress={() => {
                        setSelectionError(null);
                        setSelectedColor(color);
                      }}
                      style={[
                        styles.chip,
                        {
                          borderColor: 'transparent',
                          backgroundColor: 'transparent',
                          opacity: disabled ? 0.4 : 1,
                        },
                        selected && { transform: [{ scale: 1.04 }] },
                      ]}
                    >
                      <LiquidGlassFill glassRole="control" inset={2} borderRadius={tokens.radius.full} />
                      <AppText variant="caption" tone={selected ? 'default' : 'secondary'} numberOfLines={1}>
                        {color}
                      </AppText>
                    </Pressable>
                  );
                })
              ) : (
                <AppText variant="caption" tone="danger">No color options are available.</AppText>
              )}
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <AppText variant="subtitle">Quantity</AppText>
          <View style={styles.quantityRow}>
            <Button title="-" size="sm" variant="secondary" onPress={() => setQuantity((current) => Math.max(1, current - 1))} />
            <AppText variant="bodyBold">{quantity}</AppText>
            <Button title="+" size="sm" variant="secondary" onPress={() => setQuantity((current) => Math.min(10, current + 1))} />
          </View>
        </View>

        {submissionUnconfirmed ? (
          <AppText variant="caption" tone="danger" accessibilityRole="alert">
            We could not confirm this bag update. Close and check your Bag before trying again.
          </AppText>
        ) : selectionError ? (
          <AppText variant="caption" tone="danger">{selectionError}</AppText>
        ) : !selectedVariantValid ? (
          <AppText variant="caption" tone="danger">This size and color combination is unavailable.</AppText>
        ) : null}
      </View>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: tokens.spacing.lg,
  },
  section: {
    gap: tokens.spacing.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  chip: {
    overflow: 'hidden',
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
    borderWidth: 2,
  },
  quantityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
  },
  recommendationCard: {
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    padding: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  recommendationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  recommendationActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  whyBox: {
    gap: tokens.spacing.xs,
  },
});
