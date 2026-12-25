import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCommitCost } from '@/src/perf/commitCost';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppBackButton } from '@/components/ui/AppBackButton';
import type { AruIconLookupName } from '@/src/icons/aruIconRegistry';
import { AppText } from '@/components/ui/AppText';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { ScreenState, classifyScreenState, type ScreenStateKind } from '@/components/ui/ScreenState';
import { SearchApi } from '@/src/api/SearchApi';
import { LAYOUT, tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import type {
  SearchEntityType,
  SearchItem,
  SearchSuggestionLink,
  SearchSuggestionResponse,
  SearchTrendingLink,
} from '@/src/types/search';
import { routeForSearchItem } from '@/src/utils/mobileRouting';
import {
  getHiddenSearches,
  getLocalRecentSearches,
  removeRecentSearch,
  saveRecentSearch,
} from '@/src/utils/searchHistory';
import { perfMeasure } from '@/src/utils/perf';
import { navPerf } from '@/src/utils/navPerf';
import MobileMarketSuggestionBlocks from '@/src/features/market/components/MobileMarketSuggestionBlocks';
import { readWarmScreenState, writeWarmScreenState } from '@/src/state/screenWarmState';
import { MuseLoader } from '@/components/ui/MuseLoader';

type FilterType = 'all' | SearchEntityType;

type ResultState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; items: SearchItem[]; hasNextPage: boolean }
  | { status: 'empty' }
  // `kind` is classified where the error is caught, while the original error is
  // still in hand — a message string alone cannot distinguish "you are offline"
  // from "the server broke", and those need different copy and different advice.
  | { status: 'error'; message: string; kind: ScreenStateKind };

const FILTER_OPTIONS: Array<{ key: FilterType; label: string; emoji: string; icon?: AruIconLookupName }> = [
  { key: 'all', label: 'All', emoji: '✨' },
  { key: 'profile', label: 'Profiles', emoji: '👤', icon: 'me' },
  { key: 'brand', label: 'Brands', emoji: '🏷️' },
  { key: 'design', label: 'Runway', emoji: '👗', icon: 'runway' },
  { key: 'collection', label: 'Collections', emoji: '📁' },
  { key: 'product', label: 'Products', emoji: '🛍️', icon: 'market' },
  { key: 'tag', label: 'Tags', emoji: '#️⃣' },
];

const CURATED_TRENDING_TAGS = [
  'AnkaraStyles',
  'Streetwear',
  'AsoEbi',
  'ReadyToWear',
  'Kaftan',
  'TraditionalWear',
  'CorsetGown',
];
const SEARCH_SCREEN_DEBOUNCE_MS = 350;

function getErrorMessage(error: unknown) {
  const message =
    (error as { response?: { data?: { message?: string | string[] } }; message?: string })?.response?.data?.message;
  if (Array.isArray(message)) {
    return message.filter(Boolean).join(', ');
  }
  if (typeof message === 'string' && message.trim().length > 0) {
    return message;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return 'Search is unavailable right now.';
}

function normalizeQuery(value: string) {
  return value.trim();
}

function combineRecentQueries(
  localRecent: string[],
  remoteRecent: SearchSuggestionLink[],
  hiddenQueries: string[],
) {
  const hiddenSet = new Set(hiddenQueries);
  const merged = [
    ...localRecent.map((query) => ({ query, href: `/search?q=${encodeURIComponent(query)}` })),
    ...remoteRecent,
  ];
  const seen = new Set<string>();
  return merged.filter((entry) => {
    const key = entry.query.trim().toLowerCase();
    if (!key || hiddenSet.has(key) || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function buildSuggestionItems(payload: SearchSuggestionResponse): SearchItem[] {
  const sectionItems = (section?: { items?: SearchItem[] } | null) =>
    Array.isArray(section?.items) ? section.items : [];
  const tags = Array.isArray(payload.tags) ? payload.tags : [];

  return [
    ...sectionItems(payload.profiles),
    ...sectionItems(payload.brands),
    ...sectionItems(payload.designs),
    ...sectionItems(payload.storeCollections),
    ...sectionItems(payload.products),
    ...tags.map((tag) => ({
      id: tag.id,
      type: 'tag' as const,
      title: tag.title,
      href: tag.href,
      score: tag.score,
    })),
  ]
    .sort((left, right) => right.score - left.score)
    .slice(0, 12);
}

function getRecentQueryForSearchItem(item: SearchItem) {
  if (item.type === 'profile') {
    const handle = item.subtitle?.trim();
    if (handle?.startsWith('@') && handle.length > 1) {
      return handle;
    }
  }

  return item.title.trim();
}

function SearchSection({
  title,
  rightAction,
  children,
}: {
  title: string;
  rightAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <AppText variant="subtitle">{title}</AppText>
        {rightAction}
      </View>
      {children}
    </View>
  );
}



function SearchResultRow({
  item,
  onPress,
}: {
  item: SearchItem;
  onPress: () => void;
}) {
  const typeLabel =
    item.type === 'profile'
      ? 'Profile'
      : item.type === 'brand'
      ? 'Brand'
      : item.type === 'design'
        ? 'Runway'
        : item.type === 'collection'
          ? 'Collection'
          : item.type === 'product'
            ? 'Product'
            : '# Tag';

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.resultRow, pressed ? styles.pressed : null]}>
      <View style={styles.resultMeta}>
        <AppText variant="captionBold" tone="primary">
          {typeLabel}
        </AppText>
        <AppText variant="bodyBold" numberOfLines={1}>
          {item.title}
        </AppText>
        {item.subtitle ? (
          <AppText variant="captionRegular" tone="muted" numberOfLines={1}>
            {item.subtitle}
          </AppText>
        ) : null}
        {item.description ? (
          <AppText variant="captionRegular" tone="muted" numberOfLines={2}>
            {item.description}
          </AppText>
        ) : null}
      </View>
      <AppText variant="subtitle" tone="muted">›</AppText>
    </Pressable>
  );
}

export default function SearchScreen() {
  // First, so it times this screen's whole first render (see commitCost.ts).
  useCommitCost('Search');
  const flowKey = 'search';
  React.useEffect(() => {
    navPerf.screenMounted(flowKey);
  }, []);
  React.useLayoutEffect(() => {
    navPerf.shellVisible(flowKey);
  }, []);
  React.useEffect(() => {
    navPerf.firstVisibleUi(flowKey);
  }, []);

  const params = useLocalSearchParams<{ q?: string | string[]; type?: string | string[]; autoSubmit?: string | string[] }>();
  const initialQuery = Array.isArray(params.q) ? params.q[0] : params.q ?? '';
  const initialType = Array.isArray(params.type) ? params.type[0] : params.type;
  const autoSubmit = Array.isArray(params.autoSubmit) ? params.autoSubmit[0] : params.autoSubmit;
  const initialAutoSubmit = autoSubmit === '1' || autoSubmit === 'true';

  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState(initialQuery);
  const [filterType, setFilterType] = useState<FilterType>(
    initialType === 'profile' || initialType === 'brand' || initialType === 'design' || initialType === 'collection' || initialType === 'product' || initialType === 'tag'
      ? initialType
      : 'all',
  );
  // The full results page is shown only after an explicit submit (keyboard
  // search, recent/popular tap, or autoSubmit). While the user is still typing,
  // the live debounced search keeps results warm in the background, but the view
  // stays on suggestions so they never flash away mid-keystroke.
  const [submitted, setSubmitted] = useState(initialAutoSubmit);
  const [suggestions, setSuggestions] = useState<SearchSuggestionResponse | null>(null);
  const [suggestionsLoading, setSuggestionsLoading] = useState(true);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const [localRecent, setLocalRecent] = useState<string[]>([]);
  const [hiddenRecent, setHiddenRecent] = useState<string[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);
  const searchRequestIdRef = useRef(0);
  const activeSearchRequestKeyRef = useRef<string | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const normalizedQuery = normalizeQuery(query);
  const searchResultCacheKey = normalizedQuery ? `${normalizedQuery}::${filterType}` : null;
  const initialWarmResultState = searchResultCacheKey ? readWarmScreenState<ResultState>(searchResultCacheKey) : null;
  const [resultState, setResultState] = useState<ResultState>(() => initialWarmResultState ?? { status: 'idle' });
  const recentQueries = useMemo(
    () => combineRecentQueries(localRecent, suggestions?.recent ?? [], hiddenRecent),
    [hiddenRecent, localRecent, suggestions?.recent],
  );
  const suggestedItems = useMemo(
    () => (suggestions ? buildSuggestionItems(suggestions) : []),
    [suggestions],
  );
  const hasActiveQuery = normalizedQuery.length > 0;
  const hasTrending = Boolean(suggestions?.trending?.length);
  const showRecentSection = recentQueries.length > 0;
  const showSuggestionSection = !suggestionsError && (suggestedItems.length > 0 || (hasActiveQuery && suggestionsLoading));
  const showSuggestionRetry = hasActiveQuery && Boolean(suggestionsError) && !suggestionsLoading;
  const showPopularSection = hasTrending;
  const showDefaultPrompt =
    resultState.status === 'idle' &&
    !hasActiveQuery &&
    !showRecentSection &&
    !showSuggestionSection &&
    !showPopularSection;

  useEffect(() => {
    perfMeasure('runway-search-first-paint', 'runway-search-tap');
    navPerf.screenMounted('tabs→search');
    navPerf.shellVisible('tabs→search');
    navPerf.firstVisibleUi('tabs→search');
  }, []);

  useEffect(() => {
    if (!suggestionsLoading && resultState.status !== 'loading') {
      navPerf.mark('cached_or_empty_state_visible', 'tabs→search');
      navPerf.dataReady('tabs→search');
    }
  }, [resultState.status, suggestionsLoading]);

  const loadSuggestions = useCallback(async (value: string, signal?: AbortSignal) => {
    const nextRequestId = requestIdRef.current + 1;
    requestIdRef.current = nextRequestId;
    setSuggestionsLoading(true);
    setSuggestionsError(null);

    try {
      const payload = await SearchApi.suggest({ q: value || undefined }, signal);
      if (requestIdRef.current !== nextRequestId) return;
      setSuggestions(payload);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      if (requestIdRef.current !== nextRequestId) return;
      setSuggestionsError(getErrorMessage(error));
    } finally {
      if (requestIdRef.current === nextRequestId) {
        setSuggestionsLoading(false);
      }
    }
  }, []);

  const runSearch = useCallback(
    async (
      searchValue: string,
      nextType: FilterType = filterType,
      options: { saveToRecent?: boolean } = {},
    ) => {
      const normalized = normalizeQuery(searchValue);
      if (!normalized) {
        setResultState({ status: 'idle' });
        return;
      }

      const requestKey = `${normalized}::${nextType}`;
      if (activeSearchRequestKeyRef.current === requestKey) return;

      const cachedResult = readWarmScreenState<ResultState>(requestKey);
      const reusableCachedResult = cachedResult?.status === 'error' ? null : cachedResult;

      searchAbortRef.current?.abort();
      const controller = new AbortController();
      const nextSearchRequestId = searchRequestIdRef.current + 1;
      searchRequestIdRef.current = nextSearchRequestId;
      searchAbortRef.current = controller;
      activeSearchRequestKeyRef.current = requestKey;

      if (reusableCachedResult) {
        setResultState(reusableCachedResult);
      } else {
        setResultState({ status: 'loading' });
      }
      try {
        const payload = await SearchApi.search({
          q: normalized,
          type: nextType === 'all' ? 'all' : nextType,
          page: 1,
          limit: 24,
        }, controller.signal);
        if (searchRequestIdRef.current !== nextSearchRequestId || controller.signal.aborted) return;
        const nextResult: ResultState = payload.items.length === 0
          ? { status: 'empty' }
          : {
              status: 'ready',
              items: payload.items,
              hasNextPage: payload.meta.hasNextPage,
            };
        setResultState(nextResult);
        writeWarmScreenState(requestKey, nextResult);
        if (options.saveToRecent !== false) {
          await saveRecentSearch(normalized);
          setLocalRecent(await getLocalRecentSearches());
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
        if (searchRequestIdRef.current !== nextSearchRequestId) return;
        if (reusableCachedResult) {
          return;
        }
        const nextErrorState: ResultState = {
          status: 'error',
          message: getErrorMessage(error),
          kind: classifyScreenState(error),
        };
        setResultState(nextErrorState);
      } finally {
        if (activeSearchRequestKeyRef.current === requestKey) {
          activeSearchRequestKeyRef.current = null;
        }
        if (searchAbortRef.current === controller) {
          searchAbortRef.current = null;
        }
      }
    },
    [filterType],
  );

  useEffect(() => {
    let mounted = true;
    // Local storage reads are cheap — do not wait for InteractionManager (can
    // stall for seconds while other animations settle).
    Promise.all([getLocalRecentSearches(), getHiddenSearches()])
      .then(([recent, hidden]) => {
        if (!mounted) return;
        setLocalRecent(recent);
        setHiddenRecent(hidden);
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      suggestAbortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;
    let cancelled = false;

    debounceRef.current = setTimeout(() => {
      if (cancelled) return;
      void loadSuggestions(normalizedQuery, controller.signal);
      if (normalizedQuery) {
        void runSearch(normalizedQuery, filterType, { saveToRecent: false });
      } else {
        searchAbortRef.current?.abort();
        setResultState({ status: 'idle' });
      }
    }, SEARCH_SCREEN_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      controller.abort();
    };
  }, [filterType, loadSuggestions, normalizedQuery, runSearch]);

  useEffect(() => {
    if (autoSubmit === '1' || autoSubmit === 'true') {
      void runSearch(initialQuery, filterType);
    }
  }, [autoSubmit, filterType, initialQuery, runSearch]);

  const openSearchItem = useCallback((item: SearchItem) => {
    navPerf.tap(`search→${item.type}`);
    // Recent-search persistence is fire-and-forget; navigation must not wait on it.
    void saveRecentSearch(getRecentQueryForSearchItem(item));
    // Phase 2: use guarded drill to avoid duplicate search result pushes
    const { drillDownPush } = require('@/src/utils/mobileNavigation');
    drillDownPush(routeForSearchItem(item));
  }, []);

  const removeRecent = useCallback(async (value: string) => {
    await removeRecentSearch(value);
    setLocalRecent(await getLocalRecentSearches());
    setHiddenRecent(await getHiddenSearches());
  }, []);

  const onChangeQuery = useCallback((value: string) => {
    setQuery(value);
    // Editing the query returns the screen to suggestion mode so suggestions
    // never flash away while the user is still typing.
    setSubmitted(false);
  }, []);

  const onSubmitSearch = useCallback(() => {
    setSubmitted(true);
    void runSearch(query, filterType, { saveToRecent: true });
  }, [filterType, query, runSearch]);

  const runSubmittedSearch = useCallback((value: string) => {
    setQuery(value);
    setSubmitted(true);
    void runSearch(value, filterType);
  }, [filterType, runSearch]);

  const onClearQuery = useCallback(() => {
    suggestAbortRef.current?.abort();
    searchAbortRef.current?.abort();
    requestIdRef.current += 1;
    searchRequestIdRef.current += 1;
    setQuery('');
    setSubmitted(false);
    setSuggestions(null);
    setSuggestionsError(null);
    setSuggestionsLoading(false);
    setResultState({ status: 'idle' });
  }, []);

  const onRetrySuggestions = useCallback(() => {
    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;
    void loadSuggestions(normalizedQuery, controller.signal);
  }, [loadSuggestions, normalizedQuery]);

  const contentBottom = insets.bottom + LAYOUT.TAB_BAR_HEIGHT + tokens.spacing.xl;

  const filtersRow = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.filterScroller}
      contentContainerStyle={styles.filterRow}
    >
      {FILTER_OPTIONS.map((option) => {
        const selected = option.key === filterType;
        return (
          <Pressable
            key={option.key}
            onPress={() => {
              setFilterType(option.key);
            }}
            style={[
              styles.filterPill,
              {
                backgroundColor: 'transparent',
                borderColor: 'transparent',
              },
            ]}
          >
            <LiquidGlassFill glassRole={selected ? 'brand' : 'control'} inset={2} borderRadius={tokens.radius.full} />
            {option.icon ? (
              <AruIcon name={option.icon} size={15} active={selected} />
            ) : (
              <AppText variant="caption">{option.emoji}</AppText>
            )}
            <AppText variant="captionBold" tone={selected ? 'inverse' : 'secondary'}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
        <AppBackButton fallbackHref="/(tabs)" emoji="👈" />
        <View style={styles.searchInputWrap}>
          <Input
            label="Search"
            hideLabel
            density="compact"
            reserveFeedbackSpace={false}
            value={query}
            onChangeText={onChangeQuery}
            onSubmitEditing={onSubmitSearch}
            placeholder="Search looks, brands, designers..."
            returnKeyType="search"
            leading={
              <View style={styles.searchLeadingIcon}>
                <AruIcon name="search" size={16} />
              </View>
            }
            trailing={
              query.length > 0 ? (
                <Pressable
                  onPress={onClearQuery}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  style={styles.clearSearchButton}
                >
                  <AppText variant="captionBold" tone="muted">✕</AppText>
                </Pressable>
              ) : null
            }
            containerStyle={styles.searchFieldContainer}
          />
        </View>
      </View>

      {submitted && resultState.status === 'ready' ? (
        // Results render in a single virtualized list (not a FlatList nested in a
        // non-scrolling ScrollView) so large result sets recycle rows. Only shown
        // after an explicit submit so live typing never swaps suggestions out.
        <FlatList
          data={resultState.items}
          keyExtractor={(item) => `${item.type}-${item.id}`}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.content, { paddingBottom: contentBottom }]}
          ListHeaderComponent={
            <View style={styles.resultsHeader}>
              {filtersRow}
              <View style={styles.sectionHeader}>
                <AppText variant="subtitle">Results</AppText>
                <AppText variant="captionRegular" tone="muted">
                  {resultState.items.length} matches
                </AppText>
              </View>
            </View>
          }
          ItemSeparatorComponent={() => <View style={{ height: tokens.spacing.xs }} />}
          renderItem={({ item }) => (
            <SearchResultRow item={item} onPress={() => openSearchItem(item)} />
          )}
          initialNumToRender={12}
          windowSize={9}
          removeClippedSubviews
        />
      ) : (
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.content, { paddingBottom: contentBottom }]}
      >
        {filtersRow}

        {submitted && resultState.status === 'loading' ? (
          <Card>
            <View style={styles.stateBlock}>
              <MuseLoader size={20} />
              <AppText variant="body" tone="muted">Searching ARU...</AppText>
            </View>
          </Card>
        ) : null}

        {submitted && resultState.status === 'error' ? (
          <ScreenState
            compact
            kind={resultState.kind}
            message={resultState.message}
            onAction={onSubmitSearch}
          />
        ) : null}

        {submitted && resultState.status === 'empty' ? (
          <ScreenState
            compact
            kind="noResults"
            title="No results found"
            message="Try a different keyword, handle, or tag."
          />
        ) : null}

        {submitted && resultState.status === 'empty' && normalizeQuery(query) ? (
          <MobileMarketSuggestionBlocks
            context="SEARCH_EMPTY"
            targetType="QUERY"
            query={normalizeQuery(query)}
            surface="SEARCH"
            screenContext="SEARCH_EMPTY"
          />
        ) : null}

        {
          <>
            {showSuggestionRetry ? (
              <View style={[styles.suggestionRetryRow, { borderColor: theme.colors.border }]}>
                <AppText variant="captionRegular" tone="muted">
                  Suggestions unavailable.
                </AppText>
                <Pressable onPress={onRetrySuggestions} accessibilityRole="button" accessibilityLabel="Retry suggestions">
                  <AppText variant="captionBold" tone="primary">Retry</AppText>
                </Pressable>
              </View>
            ) : null}

            {showRecentSection ? (
              <SearchSection
                title="Recent searches"
                rightAction={
                  <Pressable
                    onPress={async () => {
                      for (const entry of recentQueries) {
                        await removeRecentSearch(entry.query);
                      }
                      setLocalRecent(await getLocalRecentSearches());
                      setHiddenRecent(await getHiddenSearches());
                    }}
                    style={styles.clearAllButton}
                  >
                    <AppText variant="captionBold" tone="danger">Clear all</AppText>
                  </Pressable>
                }
              >
                <View style={styles.recentChipsWrap}>
                  {recentQueries.map((entry) => (
                    <View
                      key={entry.query}
                      style={[
                        styles.recentChip,
                        {
                          backgroundColor: 'transparent',
                          borderColor: 'transparent',
                        },
                      ]}
                    >
                      <LiquidGlassFill glassRole="solidBrandAction" inset={2} borderRadius={tokens.radius.full} />
                      <Pressable
                        onPress={() => runSubmittedSearch(entry.query)}
                        style={styles.recentChipContent}
                      >
                        <AppText variant="caption" tone="inverse">🕘</AppText>
                        <AppText variant="body" tone="inverse" numberOfLines={1}>
                          {entry.query}
                        </AppText>
                      </Pressable>
                      <Pressable
                        onPress={() => void removeRecent(entry.query)}
                        style={styles.recentChipClose}
                        accessibilityLabel={`Remove ${entry.query}`}
                      >
                        <AppText variant="captionBold" tone="inverse">×</AppText>
                      </Pressable>
                    </View>
                  ))}
                </View>
              </SearchSection>
            ) : null}

            {showSuggestionSection ? (
              <SearchSection title="You may like">
                <View style={styles.sectionStack}>
                  {suggestionsLoading ? (
                    <View style={styles.stateInline}>
                      <MuseLoader size={20} />
                      <AppText variant="body" tone="muted">Loading suggestions...</AppText>
                    </View>
                  ) : (
                    suggestedItems.map((item) => (
                      <SearchResultRow key={`${item.type}-${item.id}`} item={item} onPress={() => openSearchItem(item)} />
                    ))
                  )}
                </View>
              </SearchSection>
            ) : null}

            {showPopularSection ? (
              <SearchSection
                title="🔥 Trending on ARU"
                rightAction={
                  <AppText variant="captionRegular" tone="muted">
                    {suggestions?.trending?.length ?? 0} trending
                  </AppText>
                }
              >
                <View style={styles.trendingChipsWrap}>
                  {suggestions?.trending.map((trend: SearchTrendingLink) => (
                    <Pressable
                      key={trend.query}
                      onPress={() => runSubmittedSearch(trend.query)}
                      style={({ pressed }) => [
                        styles.trendingPill,
                        {
                          backgroundColor: 'transparent',
                          borderColor: 'transparent',
                        },
                        pressed ? styles.pressed : null,
                      ]}
                    >
                      <LiquidGlassFill glassRole="solidBrandAction" inset={2} borderRadius={tokens.radius.full} />
                      <AppText variant="caption">🔥</AppText>
                      <AppText variant="captionBold" tone="inverse">
                        {trend.query}
                      </AppText>
                    </Pressable>
                  ))}
                </View>
              </SearchSection>
            ) : null}

            {showDefaultPrompt ? (
              <View style={styles.discoveryHub}>
                <View style={styles.sectionHeader}>
                  <AppText variant="subtitle">Explore Categories</AppText>
                </View>
                <View style={styles.categoryGrid}>
                  {[
                    { label: 'Runway Looks', type: 'design' as const, emoji: '👗', icon: 'runway' as AruIconLookupName, desc: 'Trending designs & outfits' },
                    { label: 'Fashion Brands', type: 'brand' as const, emoji: '🏷️', desc: 'Verified creators & houses' },
                    { label: 'Market Products', type: 'product' as const, emoji: '🛍️', icon: 'market' as AruIconLookupName, desc: 'Ready-to-wear & custom items' },
                    { label: 'Designers & Creators', type: 'profile' as const, emoji: '👤', icon: 'me' as AruIconLookupName, desc: 'Stylists & master tailors' },
                  ].map((cat) => (
                    <Pressable
                      key={cat.type}
                      onPress={() => {
                        setFilterType(cat.type);
                      }}
                      style={[
                        styles.categoryCard,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      {cat.icon ? (
                        <AruIcon name={cat.icon} size={22} />
                      ) : (
                        <AppText variant="subtitle">{cat.emoji}</AppText>
                      )}
                      <AppText variant="bodyBold">{cat.label}</AppText>
                      <AppText variant="caption" tone="muted">{cat.desc}</AppText>
                    </Pressable>
                  ))}
                </View>

                {/* Trending tags in default prompt */}
                <View style={[styles.section, { marginTop: tokens.spacing.md }]}>
                  <View style={styles.sectionHeader}>
                    <AppText variant="subtitle">🔥 Popular Aesthetics</AppText>
                  </View>
                  <View style={styles.trendingChipsWrap}>
                    {CURATED_TRENDING_TAGS.map((tag) => (
                      <Pressable
                        key={tag}
                        onPress={() => runSubmittedSearch(`#${tag}`)}
                        style={({ pressed }) => [
                          styles.trendingPill,
                          {
                            backgroundColor: 'transparent',
                            borderColor: 'transparent',
                          },
                          pressed ? styles.pressed : null,
                        ]}
                      >
                        <LiquidGlassFill glassRole="solidBrandAction" inset={2} borderRadius={tokens.radius.full} />
                        <AppText variant="captionBold" tone="inverse">
                          #{tag}
                        </AppText>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>
            ) : null}
          </>
        }
      </ScrollView>
      )}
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
    paddingHorizontal: tokens.spacing.md,
    paddingBottom: tokens.spacing.sm,
    borderBottomWidth: 0,
  },
  searchInputWrap: {
    flex: 1,
    minWidth: 0,
  },
  searchLeadingIcon: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchFieldContainer: {
    marginBottom: 0,
  },
  clearSearchButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radius.full,
    marginRight: tokens.spacing.xs,
  },
  clearAllButton: {
    paddingHorizontal: tokens.spacing.xs,
    paddingVertical: tokens.spacing[0],
  },
  content: {
    gap: tokens.spacing.lg,
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.md,
  },
  resultsHeader: {
    gap: tokens.spacing.lg,
    marginBottom: tokens.spacing.lg,
  },
  filterScroller: {
    alignSelf: 'stretch',
  },
  filterRow: {
    gap: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.xs,
    paddingVertical: tokens.spacing.xs,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    overflow: 'hidden',
    borderWidth: 2,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.xs,
  },
  section: {
    gap: tokens.spacing.sm,
  },
  sectionStack: {
    gap: tokens.spacing.xs,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  recentChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.xs,
  },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 2,
    borderRadius: tokens.radius.full,
    paddingLeft: tokens.spacing.sm,
    paddingRight: tokens.spacing.xs,
    paddingVertical: tokens.spacing.xs,
    gap: tokens.spacing.xs,
  },
  recentChipContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  recentChipClose: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radius.full,
  },
  trendingChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.xs,
  },
  trendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    overflow: 'hidden',
    borderWidth: 2,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
  },
  discoveryHub: {
    gap: tokens.spacing.md,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.xs,
  },
  categoryCard: {
    flexBasis: '47%',
    flexGrow: 1,
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    padding: tokens.spacing.md,
    gap: tokens.spacing.xs,
  },
  resultRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
  },
  resultMeta: {
    flex: 1,
    gap: tokens.spacing.xs,
  },
  pressed: {
    opacity: 0.82,
  },
  stateBlock: {
    minHeight: 168,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
  },
  stateInline: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  suggestionRetryRow: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
  },
});
