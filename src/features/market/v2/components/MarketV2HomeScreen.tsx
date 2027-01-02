import React, { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AppState,
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ViewToken,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useIsFocused } from 'expo-router';

import AruMark from '@/src/brand/AruMark';
import { AruIcon } from '@/components/icons/AruIcon';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { FilterChip } from '@/components/ui/FilterChip';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { QuickPressable } from '@/components/ui/QuickPressable';
import { ScreenState } from '@/components/ui/ScreenState';
import { getApiEnvironmentKey } from '@/src/api/httpClient';
import { getMarketV2Catalog, getMarketV2Page } from '@/src/api/MarketV2Api';
import { MarketSkeleton } from '@/src/features/market/components/MarketSkeleton';
import { useDeferredScreenWork } from '@/src/hooks/useDeferredScreenWork';
import { useCommitCost } from '@/src/perf/commitCost';
import { useScreenArrival, useSkeletonTiming } from '@/src/perf/usePerfStages';
import { startMarketSignalRuntime, trackMarketSignal } from '@/src/services/marketSignals';
import {
  persistScreenState,
  restorePersistentScreenState,
  removePersistentScreenState,
} from '@/src/state/persistentScreenCache';
import { readWarmScreenState } from '@/src/state/screenWarmState';
import { tokens } from '@/src/styles/tokens';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { useTheme } from '@/src/theme/ThemeProvider';
import { drillDownPush, topLevelNavigate } from '@/src/utils/mobileNavigation';
import { isUsableMediaUrl } from '@/src/utils/mediaUrlPolicy';
import { subscribeMediaSession } from '@/src/utils/mediaUrlSession';
import { navPerf } from '@/src/utils/navPerf';

import {
  MARKET_V2_AUDIENCE_LABELS,
  MARKET_V2_HOME_PREVIEW_LIMIT,
  marketV2HomeRetryPlan,
  marketV2HomePreview,
  classifyMarketV2Error,
  createMarketV2HomeSnapshot,
  describeMarketV2Filters,
  hasMarketV2Filters,
  marketV2FilterSignature,
  marketV2ItemKey,
  marketV2HomeShouldRefresh,
  marketV2SignalEpoch,
  marketV2SnapshotKey,
  normalizeMarketV2Filters,
  restoreMarketV2Home,
  retainMarketV2PublicSections,
  toggleMarketV2ListValue,
  withStableMarketV2CategoryFacets,
  type MarketV2Audience,
  type MarketV2ErrorInfo,
  type MarketV2FacetOption,
  type MarketV2Filters,
  type MarketV2Item,
  type MarketV2Section,
  type MarketV2Sort,
} from '../marketV2Contract';
import { MarketV2ImpressionTracker } from '../marketV2Impressions';
import { MarketV2ListController } from '../marketV2List';
import { openMarketV2Catalogue, openMarketV2Item, openMarketV2Section } from '../marketV2Navigation';
import {
  formatMarketV2Price,
  marketV2GuestSessionFor,
  marketV2SessionEpoch,
  trackMarketV2CardSignal,
  useMarketV2CardActions,
  useMarketV2Clips,
  useMarketV2Viewer,
  useLatest,
  type MarketV2SignalContext,
} from '../marketV2Runtime';
import type { MarketV2CardContext } from './MarketV2Cards';
import { MarketV2FilterHost, type MarketV2FilterHostHandle } from './MarketV2FilterSheet';
import {
  MARKET_V2_SIDE_PADDING,
  MARKET_V2_VIEWABILITY,
  MarketV2Hero,
  MarketV2SectionRow,
  MarketV2SectionSkeleton,
  MarketV2PiecesPreview,
  MarketV2StyleRail,
} from './MarketV2Sections';

const CATALOGUE_KEY = 'market-catalogue';
const AUDIENCES: MarketV2Audience[] = ['MEN', 'WOMEN', 'UNISEX'];
const formatPrice = (amount: number) => formatMarketV2Price(amount);

/**
 * The Market tab when the server-composed Market is switched on for this
 * build. It waits for the saved screen state to load (so a remembered answer
 * and the overnight copy are both available), then shows the server Market,
 * or the retained Market when the server has not enabled it here.
 */
export function MarketV2Gate() {
  return <MarketV2Router />;
}

function MarketV2Loading() {
  const { theme } = useTheme();
  const { insets, standardScreenBottomPadding } = useScreenChrome();
  return (
    <View style={[styles.root, { backgroundColor: theme.colors.surface, paddingTop: insets.top }]}>
      <MarketSkeleton bottomPadding={standardScreenBottomPadding} />
    </View>
  );
}

/*
  The server-composed Market is the only Market (owner, 30 Nov 2026). A
  server that is unavailable shows the error and retry states below; the app
  never falls back to the retained Market or its endpoints.
*/
function MarketV2Router() {
  return <MarketV2Home />;
}

/**
 * Thin shell: the viewer and the bag/clip actions live here, so a bag-count
 * or profile change re-renders these lines, not the Market body.
 *
 * A Market hidden behind another tab keeps showing the viewer it had; when
 * the account changes while it is hidden, it drops that content at once
 * (rendering nothing) and loads for the new viewer when it is next looked at.
 */
function MarketV2Home() {
  const viewer = useMarketV2Viewer();
  const sessionEpoch = useSyncExternalStore(subscribeMediaSession, marketV2SessionEpoch, marketV2SessionEpoch);
  const isFocused = useIsFocused();
  const [shownViewer, setShownViewer] = useState(viewer.viewerKey);
  if (isFocused && shownViewer !== viewer.viewerKey) setShownViewer(viewer.viewerKey);
  const viewerKey = shownViewer === viewer.viewerKey ? shownViewer : null;
  const actions = useMarketV2CardActions(viewerKey, viewer.signedIn);
  const displayScope = viewerKey ? `${marketV2SnapshotKey(viewerKey)}:${getApiEnvironmentKey()}` : null;
  const [restoredViewer, setRestoredViewer] = useState<string | null>(() => displayScope && readWarmScreenState(displayScope) != null ? displayScope : null);
  useEffect(() => {
    if (!displayScope) return;
    let live = true;
    void restorePersistentScreenState(displayScope).finally(() => { if (live) setRestoredViewer(displayScope); });
    return () => { live = false; };
  }, [displayScope]);
  if (!viewerKey || restoredViewer !== displayScope) return <MarketV2Loading />;
  return (
    <MarketV2HomeBody
      key={JSON.stringify([displayScope, sessionEpoch, viewer.activeBrandId])}
      viewerKey={viewerKey}
      signedIn={viewer.signedIn}
      canBag={!viewer.isBrandAccount}
      ownBrandId={viewer.activeBrandId}
      bag={actions.bag}
      clip={actions.clip}
      busy={actions.busy}
    />
  );
}

type HomeReadParts={sections:boolean;catalogue:boolean};
const ALL_HOME_READS:HomeReadParts={sections:true,catalogue:true};

type BodyProps = {
  viewerKey: string;
  signedIn: boolean;
  canBag: boolean;
  ownBrandId: string | null;
  bag: (item: MarketV2Item) => void;
  clip: (item: MarketV2Item, clipped: boolean) => void;
  busy: Record<string, true>;
};

type SectionsState = {
  phase: 'loading' | 'ready' | 'error';
  sections: MarketV2Section[];
  epoch: string | null;
  error: MarketV2ErrorInfo | null;
  /** Shown from the saved copy until the refresh lands. */
  restored: boolean;
};

type Row =
  | { key: string; type: 'hero'; section: MarketV2Section }
  | { key: string; type: 'section'; section: MarketV2Section; skipFirst: boolean }
  | { key: string; type: 'pieces'; items: MarketV2Item[] }
  | { key: string; type: 'style'; section: MarketV2Section | null }
  | { key: string; type: 'sections-loading' }
  | { key: string; type: 'sections-error'; error: MarketV2ErrorInfo }
  | { key: string; type: 'market-empty' };

const MarketV2HomeBody = memo(function MarketV2HomeBody({
  viewerKey,
  signedIn,
  canBag,
  ownBrandId,
  bag,
  clip,
  busy,
}: BodyProps) {
  useCommitCost('MarketV2');
  const { theme, scheme } = useTheme();
  const { insets, standardScreenBottomPadding } = useScreenChrome();
  const { width } = useWindowDimensions();
  const deferredReady = useDeferredScreenWork();
  const snapshotKey = `${marketV2SnapshotKey(viewerKey)}:${getApiEnvironmentKey()}`;

  // The saved copy is read once, before the first frame.
  const [restored] = useState(() =>
    restoreMarketV2Home(readWarmScreenState<unknown>(snapshotKey), viewerKey, Date.now(), (url) => isUsableMediaUrl(url)),
  );
  const [sectionsState, setSectionsState] = useState<SectionsState>(() =>
    restored
      ? { phase: 'ready', sections: restored.snapshot.sections, epoch: restored.snapshot.epoch, error: null, restored: true }
      : { phase: 'loading', sections: [], epoch: null, error: null, restored: false },
  );
  const sectionsRef = useLatest(sectionsState);

  const [list] = useState(() => {
    const controller = new MarketV2ListController({
      fetch: (request, signal) => getMarketV2Catalog(request, signal),
      now: () => Date.now(),
      guestSession: () => marketV2GuestSessionFor(viewerKey),
      sessionEpoch: marketV2SessionEpoch,
      environment: getApiEnvironmentKey,
      includeFacets: true,
      limit: MARKET_V2_HOME_PREVIEW_LIMIT,
      onAccessDenied: error => {
        setSectionsState({ phase: 'error', sections: [], epoch: null, error, restored: false });
        void removePersistentScreenState(snapshotKey);
      },
    });
    if (restored) {
      controller.restore({
        items: restored.snapshot.items,
        facets: restored.snapshot.facets,
        sortMenu: restored.snapshot.sortMenu,
        effectiveSort: restored.snapshot.effectiveSort,
        savedAt: restored.snapshot.savedAt,
      });
    }
    return controller;
  });
  const listState = useSyncExternalStore(list.subscribe, list.getState, list.getState);
  useEffect(() => () => list.dispose(), [list]);

  const [baselineCategories, setBaselineCategories] = useState<MarketV2FacetOption[]>(
    () => restored?.snapshot.facets?.categories ?? [],
  );
  useEffect(() => {
    if (hasMarketV2Filters(listState.filters) || !listState.facets?.categories.length) return;
    setBaselineCategories(listState.facets.categories);
  }, [listState.facets, listState.filters]);

  const stableFacets = useMemo(
    () => withStableMarketV2CategoryFacets(listState.facets, baselineCategories, listState.filters.categoryIds),
    [baselineCategories, listState.facets, listState.filters.categoryIds],
  );

  const filterHostRef = useRef<MarketV2FilterHostHandle>(null);
  const [refreshing, setRefreshing] = useState(false);
  const sectionsAbort = useRef<AbortController | null>(null);
  const loadSeq = useRef(0);
  const fullSuccessAt = useRef<number | null>(restored ? restored.snapshot.savedAt : null);
  const loadingRef = useRef(false);
  const focusedRef = useRef(false);
  const retryTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const retryAttempt=useRef(0);
  const activeRequest=useRef<{key:string;promise:Promise<void>}|null>(null);
  const [backgroundFailure,setBackgroundFailure]=useState(false);
  const cancelBackgroundRetry=useCallback(()=>{if(retryTimer.current)clearTimeout(retryTimer.current);retryTimer.current=null;},[]);
  const loadRef=useRef<(filters:MarketV2Filters,sort:MarketV2Sort|null,reason?:'background'|'user'|'retry',parts?:HomeReadParts)=>Promise<void>>(async()=>{});

  /** The first refresh has settled, whatever its outcome. */
  const [firstSettled, setFirstSettled] = useState(false);

  /** Both home reads, in parallel: the composed sections and the catalogue. */
  const load = useCallback(
    (filters: MarketV2Filters, sort: MarketV2Sort | null,reason:'background'|'user'|'retry'='background',parts:HomeReadParts=ALL_HOME_READS):Promise<void> => {
      const key=JSON.stringify([marketV2SessionEpoch(),marketV2FilterSignature(filters),sort]);
      if(activeRequest.current?.key===key)return activeRequest.current.promise;
      cancelBackgroundRetry();
      if(reason!=='retry')retryAttempt.current=0;
      const task=async()=>{
      const seq = ++loadSeq.current;
      const epoch = marketV2SessionEpoch();
      const environment = getApiEnvironmentKey();
      sectionsAbort.current?.abort();
      const controller = new AbortController();
      sectionsAbort.current = controller;
      loadingRef.current = true;
      if(parts.sections)setSectionsState((current) => ({ ...current, phase: current.sections.length ? 'ready' : 'loading', error: null }));
      const sectionsRead = parts.sections ? getMarketV2Page(filters, marketV2GuestSessionFor(viewerKey), controller.signal).then(
        (page) => ({ ok: true as const, page }),
        (error: unknown) => ({ ok: false as const, error }),
      ) : Promise.resolve({ok:true as const,page:{sections:sectionsRef.current.sections,epoch:sectionsRef.current.epoch}});
      const [sections, catalogue] = await Promise.all([sectionsRead, parts.catalogue?list.load(filters,sort):Promise.resolve({kind:'ok' as const})]);
      if (seq !== loadSeq.current || epoch !== marketV2SessionEpoch() || environment !== getApiEnvironmentKey()) return;
      loadingRef.current = false;
      setFirstSettled(true);
      const sectionError = sections.ok ? null : sections.error as { status?: number; response?: { status?: number } };
      const sectionCode = sectionError?.response?.status ?? sectionError?.status ?? null;
      const listCode = catalogue.kind === 'error' ? catalogue.status : null;
      if (sectionCode === 401 || sectionCode === 403 || listCode === 401 || listCode === 403) {
        const error = sectionCode === 401 || sectionCode === 403
          ? classifyMarketV2Error(sections.ok ? null : sections.error)
          : catalogue.kind === 'error' ? catalogue.error : classifyMarketV2Error(null);
        setBackgroundFailure(false);
        cancelBackgroundRetry();
        list.discard(error);
        return;
      }
      let sectionsStatus: number | null | 'ok' = 'ok';
      if (sections.ok) {
        if(parts.sections)setSectionsState(current => ({ phase: 'ready', sections: retainMarketV2PublicSections(current.sections, sections.page.sections), epoch: sections.page.epoch, error: null, restored: false }));
      } else {
        const info = classifyMarketV2Error(sections.error);
        if (info.kind === 'aborted') return;
        sectionsStatus = (sections.error as { response?: { status?: number } })?.response?.status ?? null;
        setSectionsState((current) => ({ ...current, phase: current.sections.length ? 'ready' : 'error', error: info }));
      }
      if (catalogue.kind === 'superseded') return;
      const catalogueStatus = catalogue.kind === 'ok' ? 'ok' : catalogue.status;
      const sectionFailure=sections.ok?null:classifyMarketV2Error(sections.error);
      const listFailure=catalogue.kind==='error'?catalogue.error:null;
      const {parts:retryParts,transient,delay}=marketV2HomeRetryPlan(retryAttempt.current,sectionFailure,sectionCode,listFailure,listCode);
      const warm=Boolean(sectionsRef.current.sections.length||list.getState().items.length);
      setBackgroundFailure(reason!=='user' && warm && transient);
      if(reason!=='user' && warm && delay!==null && focusedRef.current && AppState.currentState==='active'){
        retryAttempt.current++;
        retryTimer.current=setTimeout(()=>{
          retryTimer.current=null;
          if(focusedRef.current && AppState.currentState==='active' && !loadingRef.current && marketV2SessionEpoch()===epoch)
            void loadRef.current(filters,sort,'retry',retryParts);
        },delay);
      }
      if (sectionsStatus === 'ok' && catalogueStatus === 'ok') {
        retryAttempt.current=0;
        fullSuccessAt.current = Date.now();
        if (!hasMarketV2Filters(filters) && sort === null && sections.ok) {
          const state = list.getState();
          persistScreenState(
            snapshotKey,
            createMarketV2HomeSnapshot(viewerKey, fullSuccessAt.current, {
              epoch: sections.page.epoch,
              sections: sections.page.sections,
              items: state.items,
              facets: state.facets,
              sortMenu: state.sortMenu,
              effectiveSort: state.effectiveSort,
            }),
          );
        }
      }
      };
      const promise=task();
      activeRequest.current={key,promise};
      void promise.finally(()=>{if(activeRequest.current?.promise===promise)activeRequest.current=null;}).catch(()=>undefined);
      return promise;
    },
    [cancelBackgroundRetry,list, sectionsRef, snapshotKey, viewerKey],
  );
  useEffect(()=>{loadRef.current=load;},[load]);

  const filtersRef = useLatest(listState.filters);
  const sortRef = useLatest(listState.sort);

  useEffect(() => () => {
    cancelBackgroundRetry();sectionsAbort.current?.abort();loadSeq.current++;activeRequest.current=null;loadingRef.current=false;
  }, [cancelBackgroundRetry]);

  // Coming back to Market, or to the app on Market, refreshes stale content
  // behind what is on screen. Nothing runs while the tab is hidden.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current=true;
      const refreshIfStale = () => {
        // Persisted public data is display-only until server validation. A live
        // warm return within its freshness window does not start another read.
        const listCurrent = list.getState();
        if (!loadingRef.current && marketV2HomeShouldRefresh(fullSuccessAt.current, Date.now(),
          sectionsRef.current.restored || listCurrent.restored, Boolean(sectionsRef.current.error || listCurrent.error))) {
          void load(filtersRef.current, sortRef.current);
        }
      };
      refreshIfStale();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refreshIfStale();
        else cancelBackgroundRetry();
      });
      return () => {focusedRef.current=false;cancelBackgroundRetry();subscription.remove();};
    }, [cancelBackgroundRetry,filtersRef,list,load,sectionsRef,sortRef]),
  );

  useEffect(() => {
    if (!deferredReady) return undefined;
    return startMarketSignalRuntime();
  }, [deferredReady]);

  // ── Telemetry ────────────────────────────────────────────────────────
  const signalEpoch = marketV2SignalEpoch(sectionsState.epoch);
  const sectionByKey = useMemo(
    () => new Map(sectionsState.sections.map((section) => [section.key, section])),
    [sectionsState.sections],
  );
  const telemetry = useLatest({ sectionByKey, signalEpoch, restored: sectionsState.restored || listState.restored });
  const contextFor = useCallback((rowKey: string): MarketV2SignalContext => {
    const section = telemetry.current.sectionByKey.get(rowKey.replace(/^hero:/, ''));
    return {
      surface: 'MARKET_HOME',
      sectionKey: section ? section.key : CATALOGUE_KEY,
      policyVersion: section?.policyVersion ?? null,
      epoch: telemetry.current.signalEpoch,
    };
  }, [telemetry]);
  const itemsByKey = useRef(new Map<string, MarketV2Item>());
  const [tracker] = useState(
    () =>
      new MarketV2ImpressionTracker(({ rowKey, card, visibleMs }) => {
        // A saved copy was served earlier, not now: it is never impressed.
        if (telemetry.current.restored) return;
        const item = itemsByKey.current.get(`${rowKey}|${card.key}`);
        if (item) trackMarketV2CardSignal(item, 'IMPRESSION', contextFor(rowKey), card.position, visibleMs);
      }, () => Date.now()),
  );
  useEffect(() => {
    tracker.setEpoch(sectionsState.epoch);
  }, [sectionsState.epoch, tracker]);
  useEffect(() => {
    const next = new Map<string, MarketV2Item>();
    for (const section of sectionsState.sections) {
      for (const item of section.items) next.set(`${section.key}|${marketV2ItemKey(item)}`, item);
      // A hero's impression is filed under the section it leads.
      const lead = section.items[0];
      if (lead) next.set(`hero:${section.key}|${marketV2ItemKey(lead)}`, lead);
    }
    itemsByKey.current = next;
  }, [sectionsState.sections]);

  const viewedSections = useRef(new Set<string>());
  const onViewableRows = useRef(({ changed }: { changed: ViewToken[] }) => {
    for (const token of changed) {
      const row = token.item as Row | null;
      if (!row) continue;
      if (row.type === 'section' || row.type === 'hero' || (row.type === 'style' && row.section)) {
        if (row.type === 'hero') {
          const lead = row.section.items[0];
          if (token.isViewable && lead) {
            tracker.setRowCards(row.key, [{ key: marketV2ItemKey(lead), position: lead.position ?? 0 }]);
          }
        }
        tracker.setRowVisible(row.key, token.isViewable);
        if (row.section && token.isViewable && !telemetry.current.restored && !viewedSections.current.has(row.section.key)) {
          viewedSections.current.add(row.section.key);
          trackMarketSignal({
            targetType: 'SECTION',
            targetId: row.section.key,
            signalType: 'MARKET_SECTION_VIEW',
            surface: 'MARKET_HOME',
            sectionKey: row.section.key,
          });
        }
      }
    }
  }).current;

  // ── Card actions ─────────────────────────────────────────────────────
  const designIds = useMemo(
    () =>
      Array.from(new Set([...sectionsState.sections.flatMap((section) => section.items),...marketV2HomePreview(listState.items)]
        .filter((item) => item.entityType === 'DESIGN')
        .map((item) => item.id))).slice(0, 50),
    [listState.items,sectionsState.sections],
  );
  const isClipped = useMarketV2Clips(viewerKey, signedIn, deferredReady && listState.phase === 'ready', designIds);

  const onOpen = useCallback(
    (item: MarketV2Item, position: number, rowKey: string) => openMarketV2Item(item, contextFor(rowKey), position),
    [contextFor],
  );

  // Saved cards whose addresses expired wait for the first refresh; if it
  // fails they resolve their pictures by file instead.
  const cachedOnly = sectionsState.restored || listState.restored;
  const mediaPending = cachedOnly && !firstSettled;
  const cardContext = useMemo<MarketV2CardContext>(
    () => ({ isClipped, busy, canBag: canBag && !cachedOnly, ownBrandId, mediaPending, onOpen, onBag: bag, onClip: clip }),
    [bag, busy, canBag, cachedOnly, clip, isClipped, mediaPending, onOpen, ownBrandId],
  );

  // ── Filters ──────────────────────────────────────────────────────────
  const applyFilters = useCallback(
    (filters: MarketV2Filters, sort: MarketV2Sort | null) => {
      const next = normalizeMarketV2Filters(filters);
      if(marketV2FilterSignature(next)===marketV2FilterSignature(filtersRef.current)&&sort===sortRef.current)return;
      void load(next, sort,'user');
    },
    [filtersRef,load,sortRef],
  );
  const applySort = useCallback(
    (filters: MarketV2Filters, sort: MarketV2Sort | null) => {
      // A sort changes the catalogue only; the composed sections do not depend on it.
      if (marketV2FilterSignature(filters) === marketV2FilterSignature(filtersRef.current)) {
        if(sort===sortRef.current)return;
        if(activeRequest.current){void load(filtersRef.current,sort,'user');return;}
        cancelBackgroundRetry();
        setBackgroundFailure(false);
        const key=JSON.stringify([marketV2SessionEpoch(),marketV2FilterSignature(filtersRef.current),sort]);
        loadingRef.current=true;
        const promise=list.load(filtersRef.current,sort).then(()=>undefined);
        activeRequest.current={key,promise};
        void promise.finally(()=>{if(activeRequest.current?.promise===promise){activeRequest.current=null;loadingRef.current=false;}}).catch(()=>undefined);
        return;
      }
      applyFilters(filters, sort);
    },
    [applyFilters, cancelBackgroundRetry,filtersRef, list,load,sortRef],
  );
  const toggleAudience = useCallback(
    (audience: MarketV2Audience | null) => {
      const current = filtersRef.current;
      const next = audience === null ? normalizeMarketV2Filters({ ...current, audience: [] }) : toggleMarketV2ListValue(current, 'audience', audience);
      applyFilters(next, sortRef.current);
    },
    [applyFilters, filtersRef, sortRef],
  );
  const applied = useMemo(
    () => describeMarketV2Filters(listState.filters, stableFacets, formatPrice),
    [listState.filters, stableFacets],
  );

  const displayedApplied = applied.filter((entry) => !AUDIENCES.some((audience) => entry.id === `audience:${audience}`));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load(filtersRef.current, sortRef.current,'background');
    setRefreshing(false);
  }, [filtersRef, load, sortRef]);

  const onViewAll = useCallback((section: MarketV2Section) => {
    trackMarketSignal({
      targetType: 'SECTION',
      targetId: section.key,
      signalType: 'MARKET_SECTION_VIEW_ALL_CLICK',
      surface: 'MARKET_HOME',
      sectionKey: section.key,
    });
    openMarketV2Section(section.key, filtersRef.current, sortRef.current);
  }, [filtersRef, sortRef]);

  const openAllPieces=useCallback(()=>openMarketV2Catalogue('All Pieces', filtersRef.current, sortRef.current),[filtersRef,sortRef]);
  const openStyle=useCallback((category:MarketV2FacetOption)=>openMarketV2Catalogue(category.label,{categoryIds:[category.value]}),[]);

  // ── Rows ─────────────────────────────────────────────────────────────
  const rows = useMemo<Row[]>(() => {
    const result: Row[] = [];
    const { sections } = sectionsState;
    if (sectionsState.phase === 'loading' && !sections.length) {
      result.push({ key: 'sections-loading-1', type: 'sections-loading' }, { key: 'sections-loading-2', type: 'sections-loading' });
    }
    let hasStyle=false;
    sections.forEach((section, index) => {
      if(section.key==='shop-by-style' && section.items.every(item=>item.entityType==='CATEGORY')){
        hasStyle=true;result.push({key:section.key,type:'style',section});return;
      }
      // Only a curated first section leads with a hero; never a pick the app makes.
      const hero = index === 0 && section.template === 'CURATED_LIST' && section.items.length > 0;
      if (hero) result.push({ key: `hero:${section.key}`, type: 'hero', section });
      if (!hero || section.items.length > 1) {
        result.push({ key: section.key, type: 'section', section, skipFirst: hero });
      }
    });
    if(!hasStyle && stableFacets?.categories.some(category=>!category.disabled&&category.count>0))
      result.push({key:'market-style-categories',type:'style',section:null});
    const preview=marketV2HomePreview(listState.items);
    if(preview.length||listState.phase==='ready'&&sections.length)
      result.push({key:CATALOGUE_KEY,type:'pieces',items:preview});
    const failure = sectionsState.error ?? listState.error;
    if (failure && !sections.length && !preview.length) {
      result.push({ key: 'sections-error', type: 'sections-error', error: failure });
    } else if (!sections.length && listState.phase === 'ready' && !listState.items.length && !hasMarketV2Filters(listState.filters)) {
      result.push({ key: 'market-empty', type: 'market-empty' });
    }
    return result;
  }, [listState.error, listState.filters, listState.items, listState.phase, sectionsState,stableFacets?.categories]);

  const retry = useCallback(() => void load(filtersRef.current, sortRef.current,'user'), [filtersRef, load, sortRef]);

  const renderRowContent = useCallback((row: Row) => {
      switch (row.type) {
        case 'hero':
          return <MarketV2Hero section={row.section} screenWidth={width} context={cardContext} />;
        case 'section':
          return (
            <MarketV2SectionRow
              section={row.section}
              screenWidth={width}
              context={cardContext}
              impressions={tracker}
              onViewAll={onViewAll}
              skipFirst={row.skipFirst}
            />
          );
        case 'pieces':
          return <MarketV2PiecesPreview items={row.items} screenWidth={width} context={cardContext} onViewAll={openAllPieces} />;
        case 'style':
          return <MarketV2StyleRail section={row.section} facets={stableFacets?.categories??[]} screenWidth={width} context={cardContext} onOpenCategory={openStyle} onViewAll={onViewAll} impressions={tracker} />;
        case 'sections-loading':
          return <MarketV2SectionSkeleton screenWidth={width} />;
        case 'sections-error':
          return (
            <View style={styles.inlineState}>
              <AppText variant="small" tone="muted">
                {row.error.message}
              </AppText>
              <Button title="Try again" variant="secondary" size="sm" onPress={retry} />
            </View>
          );
        case 'market-empty':
        default:
          return (
            <ScreenState
              compact
              kind="empty"
              icon={<AruIcon name="market" size={38} />}
              title="The Market opens soon"
              message="Designers are getting their first pieces ready. The Runway is open in the meantime."
              actionLabel="Go to the Runway"
              onAction={() => topLevelNavigate('/' as never)}
            />
          );
      }
  }, [cardContext, onViewAll, openAllPieces,openStyle,retry,stableFacets?.categories,tracker, width]);

  const renderRow = useCallback(
    ({ item: row }: { item: Row }) => (
      <View style={styles.sectionSpacing}>
        {renderRowContent(row)}
      </View>
    ),
    [renderRowContent],
  );

  // ── Header ───────────────────────────────────────────────────────────
  const selectedAudience = listState.filters.audience ?? [];
  const showBanner = !backgroundFailure && (sectionsState.error || listState.error) && (sectionsState.sections.length || listState.items.length);
  const header = (
    <View style={styles.headerStack}>
      <View style={styles.topRow}>
        <QuickPressable onPress={() => topLevelNavigate('/' as never)} style={styles.logoButton} accessibilityLabel="Go to the Runway">
          <AruMark size={30} />
        </QuickPressable>
        <View style={styles.titleWrap}>
          <AppText variant="title" accessibilityRole="header">
            Market
          </AppText>
        </View>
        <View style={styles.topRightActions}>
          <QuickPressable
            onPress={() => drillDownPush({ pathname: '/search', params: { type: 'product' } } as never)}
            style={({ pressed }) => [styles.roundButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Search the Market"
          >
            <AruIcon name="search" size={18} />
          </QuickPressable>
          <QuickPressable
            onPress={() => filterHostRef.current?.open()}
            style={({ pressed }) => [styles.roundButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityState={{ selected: applied.length > 0 }}
            accessibilityLabel="Sort and filter the Market"
          >
            <AruIcon name="sort-filter" size={18} active={applied.length > 0} />
            {applied.length > 0 ? <View pointerEvents="none" style={[styles.appliedFilterMark, { backgroundColor: theme.colors.textPrimary }]} /> : null}
          </QuickPressable>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        <FilterChip solidSelection label="All" selected={selectedAudience.length === 0} onPress={() => toggleAudience(null)} />
        {AUDIENCES.map((audience) => (
          <FilterChip
            key={audience}
            solidSelection
            label={MARKET_V2_AUDIENCE_LABELS[audience]}
            selected={selectedAudience.includes(audience)}
            onPress={() => toggleAudience(audience)}
          />
        ))}
        {displayedApplied.map((entry) => (
          <FilterChip key={entry.id} kind="remove" label={entry.label} onPress={() => applyFilters(entry.without, sortRef.current)} />
        ))}
        {applied.length ? <FilterChip kind="link" label="Clear all" onPress={() => applyFilters({}, sortRef.current)} /> : null}
      </ScrollView>

      {listState.notice ? (
        <View style={styles.notice} accessibilityLiveRegion="polite">
          <LiquidGlassFill glassRole="brandSoft" borderRadius={tokens.radius.full} />
          <AppText variant="smallBold">{listState.notice}</AppText>
          <QuickPressable onPress={() => list.dismissNotice()} accessibilityLabel="Dismiss" hitSlop={tokens.spacing.sm}>
            <AppText variant="smallBold" tone="link">
              OK
            </AppText>
          </QuickPressable>
        </View>
      ) : null}
      {showBanner ? (
        <View style={styles.banner} accessibilityLiveRegion="polite">
          <AppText variant="smallBold" tone="muted">
            {(sectionsState.error ?? listState.error)?.kind === 'offline'
              ? 'You are offline. Showing what was loaded before.'
              : "Couldn't refresh the Market."}
          </AppText>
          <Button title="Retry" variant="secondary" size="xs" onPress={retry} />
        </View>
      ) : null}
    </View>
  );

  const loadingShell = listState.phase === 'loading' && sectionsState.phase === 'loading';
  useScreenArrival('tabs→market');
  useSkeletonTiming(loadingShell, 'tabs→market');
  useEffect(() => {
    if (!loadingShell) navPerf.dataReady('tabs→market');
  }, [loadingShell]);

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.surface, paddingTop: insets.top }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        renderItem={renderRow}
        ListHeaderComponent={header}
        contentContainerStyle={[styles.content, { paddingBottom: standardScreenBottomPadding + tokens.spacing.md }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.calm} />}
        viewabilityConfig={MARKET_V2_VIEWABILITY}
        onViewableItemsChanged={onViewableRows}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={7}
        keyboardDismissMode="on-drag"
      />
      <MarketV2FilterHost
        ref={filterHostRef}
        filters={listState.filters}
        sort={listState.sort}
        sortMenu={listState.sortMenu}
        defaultSort={listState.defaultSort}
        facets={stableFacets}
        facetsLoading={listState.pending && !stableFacets}
        facetsError={stableFacets ? null : listState.error}
        onRetryFacets={retry}
        onSearch={() => drillDownPush({ pathname: '/search', params: { type: 'product' } } as never)}
        onApply={applySort}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  appliedFilterMark: { position: 'absolute', right: 6, top: 6, width: 5, height: 5, borderRadius: 3 },
  root: {
    flex: 1,
  },
  content: {
    paddingTop: tokens.spacing.lg,
  },
  sectionSpacing: {
    marginBottom: tokens.spacing['3xl'],
  },
  headerStack: {
    paddingHorizontal: MARKET_V2_SIDE_PADDING,
    paddingTop: tokens.spacing.xs,
    paddingBottom: tokens.spacing.lg,
    gap: tokens.spacing.sm,
  },
  topRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
  },
  logoButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    minWidth: 0,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: tokens.radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRow: {
    gap: tokens.spacing.sm,
    paddingRight: MARKET_V2_SIDE_PADDING,
  },
  notice: {
    alignSelf: 'flex-start',
    minHeight: 36,
    borderRadius: tokens.radius.full,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.md,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  inlineState: {
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: MARKET_V2_SIDE_PADDING,
  },
  pressed: {
    opacity: 0.8,
  },
});
