import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { BackLink } from '@/components/ui/InlineNavLink';
import { Button } from '@/components/ui/Button';
import { StableImage } from '@/components/ui/StableImage';
import CollectionCommentsSheet from '@/components/catalog/CollectionCommentsSheet';
import {
  MobileStoreApi,
  type CollectionBagProductStatus,
  type CollectionBagSelection,
  type CollectionBagStatus,
} from '@/src/api/StoreApi';
import { SavedItemsApi } from '@/src/api/SavedItemsApi';
import { useAuth } from '@/src/auth/AuthContext';
import { useBagCount } from '@/src/features/bagging/BagCountContext';
import { useMobileBagging } from '@/src/features/bagging/useMobileBagging';
import { useResolvedImageUri } from '@/src/hooks/useResolvedImageUri';
import { BAG_ALL_LABEL, BAG_IT_LABEL } from '@/src/constants/bagging';
import { AruIcon } from '@/components/icons/AruIcon';
import { tokens } from '@/src/styles/tokens';
import { CLIP_EMOJI, CLIP_REMOVED_TOAST, clipActionLabel, clipActionHint } from '@/src/constants/clipping';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { useShopperOnlyAction } from '@/src/features/bagging/useShopperOnlyAction';
import { isWiezDebugEnabled } from '@/src/features/feed/utils/feedDiagnostics';
import { backOrNavigate, drillDownPush } from '@/src/utils/mobileNavigation';
import { navPerf } from '@/src/utils/navPerf';
import MobileMarketSuggestionBlocks from './MobileMarketSuggestionBlocks';
import { formatMoney } from '@/src/utils/money';
import { contentReferenceToParams } from '@/src/features/messaging/contentReference';
import { MuseLoader } from '@/components/ui/MuseLoader';

type CollectionCommerceViewerProps = {
  collectionId: string;
  fallbackHref?: string;
  /** Open the comments sheet on arrival — see the sheet at the end of render. */
  openComments?: boolean;
  /** Scroll to and highlight one comment (a reply notification's target). */
  initialCommentId?: string | null;
};

const shouldLogCollectionTiming = () =>
  isWiezDebugEnabled('network') ||
  process.env.EXPO_PUBLIC_BAGGING_OBSERVABILITY === 'true';

const logCollectionTiming = (event: string, startedAt: number, context: Record<string, unknown>) => {
  if (!shouldLogCollectionTiming()) return;
  console.debug('[bagging:timing]', {
    event: `mobile.collection_viewer.${event}.duration`,
    durationMs: Date.now() - startedAt,
    ...context,
  });
};

const statusBarContrast = (value: 'light' | 'dark') => (value === 'dark' ? 'light' : 'dark');

const formatPrice = (amount?: number | null, currency = 'NGN') => {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
  return formatMoney(amount, currency);
};

const formatPriceRange = (status: CollectionBagStatus | null) => {
  const range = status?.collection.priceRange;
  if (!range) return 'Price varies';
  if (typeof range.min === 'number' && typeof range.max === 'number') {
    if (range.min === range.max) return formatPrice(range.min, range.currency) ?? 'Price varies';
    return `${formatPrice(range.min, range.currency)} - ${formatPrice(range.max, range.currency)}`;
  }
  if (typeof range.min === 'number') return `From ${formatPrice(range.min, range.currency)}`;
  if (typeof range.max === 'number') return `Up to ${formatPrice(range.max, range.currency)}`;
  return 'Price varies';
};

const blockerLabel = (product: CollectionBagProductStatus) => {
  if (product.inBag) return 'Already in My Bag';
  if (product.defaultAction === 'OPEN_SELECTOR') return 'Choose size/color';
  if (product.defaultAction === 'OPEN_FITTINGS') return 'Measurements needed';
  if (product.defaultAction === 'CONFIRM_STALE_FITTINGS') return 'Confirm saved fittings';
  if (product.stockState === 'OUT_OF_STOCK') return 'Out of stock';
  return product.reason ?? 'Unavailable';
};

function CollectionCover({ status }: { status: CollectionBagStatus }) {
  const { theme } = useTheme();
  const uri = useResolvedImageUri({
    src: status.collection.coverImage,
    fileId: status.collection.coverImageId,
    enabled: Boolean(status.collection.coverImage || status.collection.coverImageId),
    debugContext: { collectionId: status.collection.id },
  });

  return (
    <View style={[styles.cover, { backgroundColor: theme.colors.surfaceAlt }]}>
      {uri ? (
        <StableImage uri={uri} resizeMode="cover" containerStyle={styles.coverImage} imageStyle={styles.coverImage} />
      ) : (
        <View style={styles.coverFallback}>
          <AruIcon name="bag-it" size={44} />
          <AppText variant="bodyBold" tone="muted">Collection preview unavailable</AppText>
        </View>
      )}
    </View>
  );
}

function ProductThumb({ product }: { product: CollectionBagProductStatus }) {
  const { theme } = useTheme();
  const uri = useResolvedImageUri({
    src: product.coverImage,
    fileId: product.coverImageId,
    enabled: Boolean(product.coverImage || product.coverImageId),
    debugContext: { productId: product.productId },
  });
  return (
    <View style={[styles.productThumb, { backgroundColor: theme.colors.surfaceAlt }]}>
      {uri ? (
        <StableImage uri={uri} resizeMode="cover" containerStyle={styles.productThumbImage} imageStyle={styles.productThumbImage} />
      ) : (
        <AruIcon name="bag-it" size={20} />
      )}
    </View>
  );
}

export function CollectionCommerceViewer({
  collectionId,
  fallbackHref = '/(tabs)/discover',
  openComments = false,
  initialCommentId = null,
}: CollectionCommerceViewerProps) {
  const { theme, scheme } = useTheme();
  const chrome = useScreenChrome();
  const toast = useToast();
  const { refuseIfBrand } = useShopperOnlyAction();
  const { status: authStatus, user } = useAuth();
  const { refreshGlobalBagCount } = useBagCount();
  const { bagProduct } = useMobileBagging();
  const [status, setStatus] = useState<CollectionBagStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(openComments);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selections, setSelections] = useState<Record<string, CollectionBagSelection>>({});
  const [staleAccepted, setStaleAccepted] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const normalizedCollectionId = String(collectionId ?? '').trim();
  const routePath = `/collection-viewer?collectionId=${normalizedCollectionId}`;
  useEffect(() => { setMenuOpen(false); }, [normalizedCollectionId, authStatus, user?.id]);

  const load = useCallback(async () => {
    if (!normalizedCollectionId) {
      setError('Collection id is missing.');
      setLoading(false);
      return;
    }

    const startedAt = Date.now();
    setLoading(true);
    setError(null);
    try {
      const nextStatus = await MobileStoreApi.getCollectionBagStatus(normalizedCollectionId);
      setStatus(nextStatus);
      setSelectedIds((current) => {
        if (current.size > 0) {
          const valid = new Set(nextStatus.products.map((product) => product.productId));
          return new Set(Array.from(current).filter((id) => valid.has(id)));
        }
        return new Set(nextStatus.products.filter((product) => product.canBag).map((product) => product.productId));
      });
      setLoading(false);
      if (authStatus === 'authenticated') {
        void SavedItemsApi.checkBatch('COLLECTION', [normalizedCollectionId])
          .then((savedMap: Record<string, boolean>) => {
            setSaved(Boolean(savedMap[normalizedCollectionId]));
          })
          .catch(() => undefined);
      } else {
        setSaved(false);
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Collection unavailable.');
    } finally {
      setLoading(false);
      logCollectionTiming('initial_load', startedAt, { collectionId: normalizedCollectionId });
    }
  }, [authStatus, normalizedCollectionId]);

  useEffect(() => {
    navPerf.screenMounted('collection_viewer');
    navPerf.shellVisible('collection_viewer');
    navPerf.firstVisibleUi('collection_viewer');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!loading && status) {
      navPerf.dataReady('collection_viewer');
    }
  }, [loading, status]);

  const selectedProducts = useMemo(
    () => status?.products.filter((product) => selectedIds.has(product.productId)) ?? [],
    [selectedIds, status?.products],
  );

  const selectedTotal = selectedProducts
    .filter((product) => product.canBag || product.defaultAction === 'OPEN_SELECTOR' || product.defaultAction === 'CONFIRM_STALE_FITTINGS')
    .reduce((sum, product) => sum + product.price, 0);

  const isOwnBrand = Boolean(
    status?.products.some((product) => product.sourceStatus.userState.isOwner) ||
      (status?.collection.brandId && (user?.activeBrandId === status.collection.brandId || user?.storeId === status.collection.brandId)),
  );

  const requireAuth = useCallback((message: string) => {
    if (authStatus === 'authenticated') return true;
    toast.info(message);
    drillDownPush({ pathname: '/(auth)/login', params: { next: routePath } } as any);
    return false;
  }, [authStatus, routePath, toast]);

  const goBack = useCallback(() => {
    backOrNavigate(fallbackHref as any);
  }, [fallbackHref]);

  const reloadAfterMutation = useCallback(async () => {
    await Promise.all([refreshGlobalBagCount({ forceRefresh: true }), load()]);
  }, [load, refreshGlobalBagCount]);

  const handleBagAll = useCallback(async () => {
    if (!requireAuth('Sign in to bag this collection.')) return;
    if (!status || isOwnBrand) {
      toast.info(isOwnBrand ? 'Brands cannot bag their own collection.' : 'Collection is not ready.');
      return;
    }

    setBusy('bag-all');
    try {
      const result = await MobileStoreApi.bagCollectionAll(normalizedCollectionId, {
        selections,
        acknowledgements: { staleFittingsAccepted: staleAccepted },
      });
      if (result.blocked.length > 0) {
        toast.info(`${result.blocked.length} product${result.blocked.length === 1 ? '' : 's'} need attention before Bag All.`);
      } else {
        toast.success(`${result.summary.addedCount} product${result.summary.addedCount === 1 ? '' : 's'} added to My Bag.`);
      }
      await reloadAfterMutation();
    } catch (nextError) {
      toast.error(nextError instanceof Error ? nextError.message : 'Unable to bag this collection.');
    } finally {
      setBusy(null);
    }
  }, [isOwnBrand, normalizedCollectionId, reloadAfterMutation, requireAuth, selections, staleAccepted, status, toast]);

  const handleBagSelected = useCallback(async () => {
    if (!requireAuth('Sign in to bag selected products.')) return;
    if (selectedProducts.length === 0) {
      toast.info('Select at least one product.');
      return;
    }

    setBusy('bag-selected');
    try {
      const result = await MobileStoreApi.bagCollectionSelected(normalizedCollectionId, {
        productIds: selectedProducts.map((product) => product.productId),
        selections,
        acknowledgements: { staleFittingsAccepted: staleAccepted },
      });
      if (result.blocked.length > 0) {
        toast.info(`${result.blocked.length} selected product${result.blocked.length === 1 ? '' : 's'} need attention.`);
      } else {
        toast.success(`${result.summary.addedCount} selected product${result.summary.addedCount === 1 ? '' : 's'} added to My Bag.`);
      }
      await reloadAfterMutation();
    } catch (nextError) {
      toast.error(nextError instanceof Error ? nextError.message : 'Unable to bag selected products.');
    } finally {
      setBusy(null);
    }
  }, [normalizedCollectionId, reloadAfterMutation, requireAuth, selectedProducts, selections, staleAccepted, toast]);

  const handleProductBag = useCallback(async (product: CollectionBagProductStatus) => {
    if (!requireAuth('Sign in to bag this product.')) return;
    setBusy(`product:${product.productId}`);
    try {
      await bagProduct({ id: product.productId, name: product.name });
      await reloadAfterMutation();
    } catch (nextError) {
      toast.error(nextError instanceof Error ? nextError.message : 'Unable to update your bag.');
    } finally {
      setBusy(null);
    }
  }, [bagProduct, reloadAfterMutation, requireAuth, toast]);

  const toggleProduct = useCallback((productId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }, []);

  const updateSelection = useCallback((productId: string, patch: CollectionBagSelection) => {
    setSelections((current) => ({
      ...current,
      [productId]: {
        ...current[productId],
        ...patch,
      },
    }));
  }, []);

  const handleSave = useCallback(async () => {
    if (refuseIfBrand('saving collections')) return;
    if (!requireAuth('Sign in to save collections.')) return;
    setBusy('save');
    const previous = saved;
    setSaved(!previous);
    try {
      if (previous) {
        await SavedItemsApi.unsaveCatalogTarget({ targetType: 'COLLECTION', collectionId: normalizedCollectionId });
        toast.success(CLIP_REMOVED_TOAST);
      } else {
        await SavedItemsApi.saveCatalogTarget({ targetType: 'COLLECTION', collectionId: normalizedCollectionId });
        toast.success('Collection saved.');
      }
    } catch (nextError) {
      setSaved(previous);
      toast.error(nextError instanceof Error ? nextError.message : 'Unable to update saved collections.');
    } finally {
      setBusy(null);
    }
  }, [normalizedCollectionId, requireAuth, saved, toast]);

  const handleShare = useCallback(async () => {
    if (!status) return;
    setBusy('share');
    try {
      await Share.share({
        title: status.collection.title,
        message: `${status.collection.title}\n${status.collection.brandName ?? 'ARU'}\n${routePath}`,
      });
    } catch (nextError) {
      toast.error(nextError instanceof Error ? nextError.message : 'Unable to share this collection.');
    } finally {
      setBusy(null);
    }
  }, [routePath, status, toast]);

  const handleMessage = useCallback(() => {
    if (!status?.collection.brandId) {
      toast.info('Brand messaging is unavailable for this collection.');
      return;
    }
    if (!requireAuth('Sign in to message this brand.')) return;
    if (isOwnBrand) {
      toast.info('Messaging is disabled for your own brand.');
      return;
    }
    /*
      Carry the collection with the tap. Messaging a brand FROM a piece of
      content is a remark about that content — sending it bare left the brand
      reading a sentence with no subject.
    */
    drillDownPush({
      pathname: '/messages/[threadId]',
      params: {
        threadId: 'resolve',
        brandId: status.collection.brandId,
        ...contentReferenceToParams({
          kind: 'DESIGN',
          id: status.collection.id,
          title: status.collection.title,
          coverUrl: status.collection.coverImage,
          coverFileId: status.collection.coverImageId,
        }),
      },
    } as any);
  }, [
    isOwnBrand,
    requireAuth,
    status?.collection.brandId,
    status?.collection.coverImage,
    status?.collection.coverImageId,
    status?.collection.id,
    status?.collection.title,
    toast,
  ]);

  const renderProduct = ({ item }: { item: CollectionBagProductStatus }) => {
    const selected = selectedIds.has(item.productId);
    const selection = selections[item.productId] ?? {};
    return (
      <Pressable
        onPress={() => drillDownPush({ pathname: '/products/[productId]', params: { productId: item.productId, returnTo: routePath } } as any)}
        style={({ pressed }) => [
          styles.productCard,
          { backgroundColor: theme.colors.surface, borderColor: 'transparent' },
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.name}`}
      >
        <ProductThumb product={item} />
        <View style={styles.productBody}>
          <View style={styles.productHeader}>
            <View style={styles.productTitleBlock}>
              <AppText variant="bodyBold" numberOfLines={1}>{item.name}</AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                <AppText variant="moneySmall" tone="itemPrice">{formatPrice(item.price, item.currency)}</AppText> · {blockerLabel(item)}
              </AppText>
            </View>
            <Pressable
              onPress={(event) => {
                event.stopPropagation();
                toggleProduct(item.productId);
              }}
              style={({ pressed }) => [
                styles.selectBox,
                { borderColor: 'transparent', backgroundColor: theme.colors.surfaceAlt },
                selected && { transform: [{ scale: 1.04 }] },
                pressed && styles.pressed,
              ]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`Select ${item.name}`}
            >
              <AppText variant={selected ? 'bodyBold' : 'captionBold'} tone={selected ? 'default' : 'muted'}>{selected ? 'On' : 'Off'}</AppText>
            </Pressable>
          </View>

          {item.defaultAction === 'OPEN_SELECTOR' ? (
            <View style={styles.optionStack}>
              {item.requiresSize ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
                  {item.availableSizes.map((size) => (
                    <Pressable
                      key={`${item.productId}:size:${size}`}
                      onPress={(event) => {
                        event.stopPropagation();
                        updateSelection(item.productId, { selectedSize: size });
                      }}
                      style={({ pressed }) => [
                        styles.optionChip,
                        {
                          backgroundColor: theme.colors.surfaceAlt,
                          borderColor: 'transparent',
                        },
                        selection.selectedSize === size && { transform: [{ scale: 1.04 }] },
                        pressed && styles.pressed,
                      ]}
                    >
                      <AppText variant="captionBold" tone={selection.selectedSize === size ? 'default' : 'secondary'}>{size}</AppText>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
              {item.requiresColor ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
                  {item.availableColors.map((color) => (
                    <Pressable
                      key={`${item.productId}:color:${color}`}
                      onPress={(event) => {
                        event.stopPropagation();
                        updateSelection(item.productId, { selectedColor: color });
                      }}
                      style={({ pressed }) => [
                        styles.optionChip,
                        {
                          backgroundColor: theme.colors.surfaceAlt,
                          borderColor: 'transparent',
                        },
                        selection.selectedColor === color && { transform: [{ scale: 1.04 }] },
                        pressed && styles.pressed,
                      ]}
                    >
                      <AppText variant="captionBold" tone={selection.selectedColor === color ? 'default' : 'secondary'}>{color}</AppText>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
            </View>
          ) : null}

          <View style={styles.productActions}>
            <Button
              title={BAG_IT_LABEL}
              bagPulse
              left={<AruIcon name="bag-it" size={16} active theme={item.inBag ? undefined : 'dark'} />}
              size="sm"
              variant={item.inBag ? 'secondary' : 'brand'}
              disabled={item.inBag || busy === `product:${item.productId}`}
              loading={busy === `product:${item.productId}`}
              onPress={() => handleProductBag(item)}
            />
            <Button
              title="View"
              size="sm"
              variant="outline"
              onPress={() => drillDownPush({ pathname: '/products/[productId]', params: { productId: item.productId, returnTo: routePath } } as any)}
            />
          </View>
        </View>
      </Pressable>
    );
  };

  if (loading && !status) {
    return (
      <SafeAreaView edges={[]} style={[styles.root, { backgroundColor: theme.colors.bg, paddingTop: chrome.insets.top }]}>
        <StatusBar style={statusBarContrast(scheme)} />
        <View style={styles.centerState}>
          <MuseLoader size={20} />
          <AppText variant="bodyBold">Loading collection</AppText>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !status) {
    return (
      <SafeAreaView edges={[]} style={[styles.root, { backgroundColor: theme.colors.bg, paddingTop: chrome.insets.top }]}>
        <StatusBar style={statusBarContrast(scheme)} />
        <View style={styles.centerState}>
          <AppText variant="subtitle">Collection unavailable</AppText>
          <AppText variant="body" tone="secondary">{error ?? 'Try again later.'}</AppText>
          <Button title="Retry" onPress={() => void load()} />
          {/* A way back is not a decision — see InlineNavLink. */}
          <BackLink label="Market" onPress={goBack} />
        </View>
      </SafeAreaView>
    );
  }

  const blockerProducts = status.products.filter((product) => !product.canBag || product.inBag);

  return (
    <SafeAreaView edges={[]} style={[styles.root, { backgroundColor: theme.colors.bg, paddingTop: chrome.insets.top }]}>
      <StatusBar style={statusBarContrast(scheme)} />
      <FlatList
        data={status.products}
        keyExtractor={(item) => item.productId}
        renderItem={renderProduct}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.topBar}>
              <Pressable
                onPress={goBack}
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                accessibilityRole="link"
                accessibilityLabel="Back"
              >
                <AppText variant="subtitle">{String.fromCodePoint(0x1f448)}</AppText>
              </Pressable>
              <Pressable
                testID="collection-more-actions"
                onPress={() => setMenuOpen(true)}
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Collection actions"
                accessibilityState={{ expanded: menuOpen }}
              >
                <AppText variant="h2">⋯</AppText>
              </Pressable>
            </View>

            <CollectionCover status={status} />
            <View style={styles.titleStack}>
              <AppText variant="h2" numberOfLines={2}>{status.collection.title}</AppText>
              {status.collection.description ? <AppText variant="body" tone="secondary">{status.collection.description}</AppText> : null}
              <View style={styles.metaRow}>
                <AppText variant="captionBold" tone="muted">{status.collection.productCount} products</AppText>
                <AppText variant="moneySmall" tone="itemPrice">{formatPriceRange(status)}</AppText>
              </View>
              <View style={[styles.summaryGrid, { borderTopColor: theme.colors.border }]}>
                <View style={styles.summaryCell}>
                  <AppText variant="bodyBold">{status.summary.eligibleCount}</AppText>
                  <AppText variant="caption" tone="muted">Ready</AppText>
                </View>
                <View style={styles.summaryCell}>
                  <AppText variant="bodyBold">{status.summary.blockedCount}</AppText>
                  <AppText variant="caption" tone="muted">Blocked</AppText>
                </View>
                <View style={styles.summaryCell}>
                  <AppText variant="bodyBold">{status.summary.alreadyInBagCount}</AppText>
                  <AppText variant="caption" tone="muted">In bag</AppText>
                </View>
              </View>
            </View>

            <View style={styles.headerActions}>
              <Button title="Open gallery" variant="outline" onPress={() => drillDownPush({ pathname: '/collection-gallery', params: { collectionId: normalizedCollectionId } } as any)} />
              <Button title="Message brand" variant="outline" onPress={handleMessage} disabled={!status.collection.brandId || isOwnBrand} />
            </View>

            {blockerProducts.length > 0 ? (
              <View style={[styles.blockerPanel, { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border }]}>
                <AppText variant="bodyBold">Resolve before Bag All</AppText>
                {blockerProducts.slice(0, 6).map((product) => (
                  <AppText key={`blocker-${product.productId}`} variant="caption" tone={product.inBag ? 'muted' : 'warning'}>
                    {product.name}: {blockerLabel(product)}
                  </AppText>
                ))}
                {status.summary.staleFittingsCount > 0 ? (
                  <Button
                    title={staleAccepted ? 'Stale fittings accepted' : 'Accept stale fittings'}
                    size="sm"
                    variant={staleAccepted ? 'secondary' : 'outline'}
                    onPress={() => setStaleAccepted((current) => !current)}
                  />
                ) : null}
              </View>
            ) : null}

            <View style={styles.sectionHeader}>
              <AppText variant="subtitle">Products in collection</AppText>
              <AppText variant="captionBold" tone="muted">{selectedProducts.length} selected</AppText>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.centerState}>
            <AppText variant="subtitle">No products available</AppText>
            <AppText variant="body" tone="secondary">This collection does not have public products yet.</AppText>
          </View>
        }
        ListFooterComponent={
          <View style={[styles.footerSuggestions, { paddingBottom: chrome.standardScreenBottomPadding + 120 }]}>
            <MobileMarketSuggestionBlocks
              context="COLLECTION_DETAIL"
              targetType="COLLECTION"
              targetId={normalizedCollectionId}
              surface="COLLECTION_DETAIL"
              screenContext="COLLECTION_DETAIL"
            />
          </View>
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      <View style={[styles.stickyBar, { backgroundColor: theme.colors.bottomSheetSurface, borderColor: theme.colors.border, paddingBottom: chrome.standardScreenBottomPadding + tokens.spacing.sm }]}>
        <View style={styles.stickyCopy}>
          <AppText variant="captionBold" tone="muted">{selectedProducts.length} selected</AppText>
          <AppText variant="bodyBold">{formatPrice(selectedTotal, status.summary.currency) ?? 'Select products'}</AppText>
        </View>
        <View style={styles.stickyActions}>
          <Button title="Bag selected" size="sm" variant="outline" onPress={handleBagSelected} disabled={selectedProducts.length === 0 || Boolean(busy)} loading={busy === 'bag-selected'} />
          <Button title={BAG_ALL_LABEL} bagPulse size="sm" variant="brand" onPress={handleBagAll} disabled={Boolean(busy) || isOwnBrand} loading={busy === 'bag-all'} />
        </View>
      </View>

      <Modal visible={menuOpen} transparent animationType="none" onRequestClose={() => setMenuOpen(false)}>
        <View style={[styles.menuOverlay, { paddingTop: chrome.insets.top + tokens.spacing.md + 48 }]}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close collection actions" onPress={() => setMenuOpen(false)} />
          <View accessibilityViewIsModal style={[styles.menu, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Share" disabled={Boolean(busy)}
              style={({ pressed }) => [styles.menuAction, pressed && styles.pressed]}
              onPress={() => { setMenuOpen(false); void handleShare(); }}>
              <AppText variant="bodyBold">Share</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={clipActionHint(saved)} disabled={Boolean(busy)}
              style={({ pressed }) => [styles.menuAction, pressed && styles.pressed]}
              onPress={() => { setMenuOpen(false); void handleSave(); }}>
              <AppText variant="bodyBold">{CLIP_EMOJI} {clipActionLabel(saved)}</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Comment notifications targeting a store collection used to open the
          retired `CollectionDetailViewer`, which is where the comments lived.
          Consolidating onto this viewer means the comments come with it —
          otherwise those notifications would open a screen with no comments on
          it and no sign that any exist. */}
      <CollectionCommentsSheet
        visible={commentsOpen}
        collectionId={collectionId}
        collectionTitle={status.collection.title ?? null}
        initialCommentId={initialCommentId}
        onClose={() => setCommentsOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  listContent: {
    gap: tokens.spacing.md,
  },
  footerSuggestions: {
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.sm,
  },
  header: {
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.md,
  },
  topBar: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cover: {
    height: 240,
    borderRadius: tokens.radius.xl,
    overflow: 'hidden',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  coverFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
  },
  titleStack: {
    gap: tokens.spacing.sm,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: tokens.spacing.sm,
    gap: tokens.spacing.sm,
  },
  summaryCell: {
    flexGrow: 1,
    minWidth: 62,
    gap: 2,
  },
  menuOverlay: { flex: 1, alignItems: 'flex-end', paddingHorizontal: tokens.spacing.lg, backgroundColor: 'rgba(0,0,0,0.18)' },
  menu: { minWidth: 152, maxWidth: '100%', borderWidth: StyleSheet.hairlineWidth, borderRadius: tokens.radius.md, paddingHorizontal: tokens.spacing.sm },
  menuAction: { minHeight: 48, paddingVertical: tokens.spacing.sm, paddingHorizontal: tokens.spacing.md, justifyContent: 'center' },
  headerActions: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  blockerPanel: {
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    padding: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  productCard: {
    marginHorizontal: tokens.spacing.lg,
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    padding: tokens.spacing.md,
    flexDirection: 'row',
    gap: tokens.spacing.md,
  },
  productThumb: {
    width: 84,
    height: 104,
    borderRadius: tokens.radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  productThumbImage: {
    width: '100%',
    height: '100%',
  },
  productBody: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spacing.sm,
  },
  productHeader: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  productTitleBlock: {
    flex: 1,
    minWidth: 0,
  },
  selectBox: {
    minWidth: 46,
    height: 34,
    borderRadius: tokens.radius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.sm,
  },
  optionStack: {
    gap: tokens.spacing.xs,
  },
  optionRow: {
    gap: tokens.spacing.xs,
    paddingRight: tokens.spacing.md,
  },
  optionChip: {
    minHeight: 32,
    borderRadius: tokens.radius.full,
    borderWidth: 2,
    paddingHorizontal: tokens.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productActions: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  stickyBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 2,
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
  },
  stickyCopy: {
    flex: 1,
    minWidth: 0,
  },
  stickyActions: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.md,
    padding: tokens.spacing.xl,
  },
  pressed: {
    opacity: 0.72,
  },
});

export default CollectionCommerceViewer;
