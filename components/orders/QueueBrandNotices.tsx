import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { CustomOrderQueueApi } from '@/src/api/CustomOrderQueueApi';
import { tokens } from '@/src/styles/tokens';

type Notice = Awaited<ReturnType<typeof CustomOrderQueueApi.notices>>['notices'][number];

export function QueueBrandNotices({ enabled }: { enabled: boolean }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    if (!enabled) { setNotices([]); setOpen(false); setError(false); setLoading(false); return; }
    let alive = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    setError(false);
    const load = async () => {
      if (!alive) return;
      setLoading(true);
      try {
        const response = await CustomOrderQueueApi.notices();
        const values = response.notices;
        if (!alive) return;
        const now = Date.parse(response.serverNow);
        const visible = values.filter((notice) => (!notice.startsAt || Date.parse(notice.startsAt) <= now)
          && (!notice.endsAt || Date.parse(notice.endsAt) > now));
        failures = 0;
        setNotices(visible); setError(false); setLoading(false);
        // Refresh at publication boundaries, with a bounded poll for admin changes.
        const boundaries = values.flatMap((notice) => [notice.startsAt, notice.endsAt])
          .filter((date): date is string => Boolean(date)).map(Date.parse).filter((time) => time > now);
        const delay = Math.max(1000, Math.min(60000, ...boundaries.map((time) => time - now)));
        timeout = setTimeout(() => void load(), delay);
      } catch {
        if (alive) {
          failures += 1;
          setNotices(current => current.filter(notice => !notice.endsAt || Date.parse(notice.endsAt) > Date.now()));
          setLoading(false);
          setError(failures >= 3);
          timeout = setTimeout(() => void load(), Math.min(60000, 5000 * (2 ** Math.min(failures - 1, 4))));
        }
      }
    };
    void load();
    return () => { alive = false; if (timeout) clearTimeout(timeout); };
  }, [enabled, retry]));
  if (!enabled || (!notices.length && !error)) return null;
  return (
    <View>
      {notices.length > 0 ? <Button variant="ghost" title={`📣 ARU brand notices (${notices.length})`} onPress={() => setOpen(true)} /> : null}
      {error && !loading ? <Button variant="ghost" title="ARU notices unavailable · Retry" onPress={() => setRetry(value => value + 1)} /> : null}
      <AppBottomSheet visible={open} title="ARU brand notices" onClose={() => setOpen(false)} scrollable>
        <View style={{ gap: tokens.spacing.md }}>
          {notices.length ? notices.map((notice) => <View key={notice.id} style={{ gap: tokens.spacing.sm, paddingVertical: tokens.spacing.sm }}>
            <AppText variant="subtitle">{notice.title}</AppText>
            <AppText variant="body">{notice.body}</AppText>
            {notice.endsAt ? <AppText variant="captionRegular" tone="muted">Ends {new Date(notice.endsAt).toLocaleString()}</AppText> : null}
          </View>) : <AppText variant="body" tone="muted">There are no current notices.</AppText>}
          {error ? <AppText variant="captionRegular" tone="muted">The latest notices could not be refreshed. Existing unexpired notices are shown.</AppText> : null}
          <AppText variant="captionRegular" tone="muted">Notices are informational. Your subscription and checkout show any configured capacity or charge changes.</AppText>
        </View>
      </AppBottomSheet>
    </View>
  );
}
