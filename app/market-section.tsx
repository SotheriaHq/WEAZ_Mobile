import { useLocalSearchParams } from 'expo-router';
import { useCommitCost } from '@/src/perf/commitCost';

import { readMarketSectionParam } from '@/src/features/market/components/MarketSectionDetailScreen';
import { MarketV2ListScreen } from '@/src/features/market/v2/components/MarketV2ListScreen';

type Param = string | string[];

export default function MarketSectionRoute() {
  // First, so it times the section screen's whole first render (commitCost.ts).
  useCommitCost('MarketSection');
  const params = useLocalSearchParams<{
    sectionKey?: Param;
    parentKey?: Param;
    catalogue?: Param;
    title?: Param;
    filters?: Param;
    sort?: Param;
  }>();
  // Server-composed See All and category pages only: no retained section reader.
  const catalogue = readMarketSectionParam(params.catalogue) === '1';
  return (
    <MarketV2ListScreen
      sectionKey={catalogue ? null : (readMarketSectionParam(params.sectionKey) ?? null)}
      title={readMarketSectionParam(params.title) ?? null}
      filters={readMarketSectionParam(params.filters) ?? null}
      sort={readMarketSectionParam(params.sort) ?? null}
      parentKey={readMarketSectionParam(params.parentKey) ?? null}
    />
  );
}
