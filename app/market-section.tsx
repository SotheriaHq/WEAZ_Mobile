import { useLocalSearchParams } from 'expo-router';
import { useCommitCost } from '@/src/perf/commitCost';

import { readMarketSectionParam } from '@/src/features/market/marketSectionParam';
import { MarketV2ListScreen } from '@/src/features/market/v2/components/MarketV2ListScreen';

type Param = string | string[];

export default function MarketSectionRoute() {
  useCommitCost('MarketSection');
  const params = useLocalSearchParams<{
    sectionKey?: Param;
    parentKey?: Param;
    catalogue?: Param;
    title?: Param;
    filters?: Param;
    sort?: Param;
  }>();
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
