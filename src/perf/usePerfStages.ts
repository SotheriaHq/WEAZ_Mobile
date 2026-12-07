import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import { perfAnnotate, perfMark, perfNote } from '@/src/perf/wiezPerf';

export function useSkeletonTiming(loading: boolean, label: string): void {
  const sawSkeletonRef = useRef(false);
  const settledRef = useRef(false);

  useEffect(() => {
    if (settledRef.current) return;

    if (loading) {
      if (!sawSkeletonRef.current) {
        sawSkeletonRef.current = true;
        perfNote('RENDER', 'skeleton_shown', label);
      }
      return;
    }

    settledRef.current = true;
    if (!sawSkeletonRef.current) perfAnnotate('no_skeleton');
    perfMark('skeleton_removed', {
      detail: sawSkeletonRef.current ? label : `${label}:never_shown`,
    });
  }, [label, loading]);
}

export function useFirstMeaningfulRender(
  hasMeaningfulContent: boolean,
  label: string,
): void {
  const reportedRef = useRef(false);

  useEffect(() => {
    if (reportedRef.current || !hasMeaningfulContent) return;
    reportedRef.current = true;
    perfMark('first_meaningful_render', { detail: label });
  }, [hasMeaningfulContent, label]);
}

export function useScreenArrival(label: string): void {
  useFocusEffect(
    useCallback(() => {
      perfMark('screen_mount', { detail: `${label}:focus` });
      return undefined;
    }, [label]),
  );
}

export function useDataUsable(hasData: boolean, label: string): void {
  const reportedRef = useRef(false);

  useEffect(() => {
    if (reportedRef.current || !hasData) return;
    reportedRef.current = true;
    perfMark('data_usable', { detail: label });
  }, [hasData, label]);
}
