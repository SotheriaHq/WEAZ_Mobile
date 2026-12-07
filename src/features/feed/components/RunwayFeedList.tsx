import React from 'react';
import { Animated, FlatList, type FlatListProps } from 'react-native';

import { useCommitCost } from '@/src/perf/commitCost';
import type { FeedListEntry } from '@/src/features/feed/components/feedComponentTypes';

export type RunwayFeedListProps = FlatListProps<FeedListEntry>;

type AnimatedRunwayListProps = RunwayFeedListProps & { ref?: React.Ref<FlatList<FeedListEntry>> };

const AnimatedFlatList = Animated.createAnimatedComponent(
  FlatList,
) as unknown as React.ComponentType<AnimatedRunwayListProps>;

const RunwayFeedListInner = React.forwardRef<FlatList<FeedListEntry>, RunwayFeedListProps>(function RunwayFeedList(
  props,
  ref,
) {
  useCommitCost('RunwayList');
  return <AnimatedFlatList ref={ref} {...props} />;
});

export const RunwayFeedList = React.memo(RunwayFeedListInner);
