import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { ProfileApi, type FittingAccess, type FittingAccessRow } from '@/src/api/ProfileApi';

const recipientName = (row: FittingAccessRow) => row.viewer?.username ? '@' + row.viewer.username : [row.viewer?.firstName, row.viewer?.lastName].filter(Boolean).join(' ') || row.viewerId;

export function FittingAccessPanel({ visibility }: { visibility?: 'PUBLIC' | 'PRIVATE' }) {
  const [access, setAccess] = useState<FittingAccess | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const controller = useRef<AbortController | null>(null);

  const reload = useCallback(async () => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setPhase('loading');
    try {
      const next = await ProfileApi.getFittingAccess(request.signal);
      if (!request.signal.aborted) {
        setAccess(next);
        setPhase('ready');
      }
    } catch {
      if (!request.signal.aborted) setPhase('unavailable');
    }
  }, []);

  useEffect(() => {
    void reload();
    return () => controller.current?.abort();
  }, [reload]);

  const respond = async (id: string, decision: 'APPROVE' | 'REJECT' | 'REVOKE') => {
    if (pendingRef.current || controller.current?.signal.aborted) return;
    pendingRef.current = true;
    setPending(true);
    try {
      await ProfileApi.respondToFittingAccess(id, decision);
    } catch {
      if (!controller.current?.signal.aborted) Alert.alert('Update not confirmed', 'Check the current fitting access before trying again.');
    } finally {
      if (!controller.current?.signal.aborted) {
        await reload();
        if (!controller.current?.signal.aborted) setPending(false);
      }
      pendingRef.current = false;
    }
  };

  return <View style={{ gap: 12 }}>
    <AppText variant="smallBold">Granted access</AppText>
    <AppText variant="small" tone="secondary">{visibility === 'PUBLIC' ? 'Your profile is public. Removing a grant does not make it private.' : 'Grants stay active until revoked.'}</AppText>
    {phase === 'loading' ? <AppText variant="small">Loading fitting access…</AppText> : phase === 'unavailable' || !access ? (
      <View style={{ gap: 8 }}>
        <AppText variant="small">Fitting access unavailable.</AppText>
        <Pressable accessibilityRole="button" disabled={pending} onPress={() => void reload()} style={{ minHeight: 44, justifyContent: 'center' }}><AppText variant="smallBold">Retry</AppText></Pressable>
      </View>
    ) : <>
      {access.sharesGiven.length === 0 ? <AppText variant="small">No active grants.</AppText> : access.sharesGiven.map((row) => (
        <View key={row.id} style={{ gap: 4 }}>
          <AppText variant="smallBold">{recipientName(row)}</AppText>
          <AppText variant="small" tone="secondary">{row.canReshare ? 'Can re-share' : 'View only'}</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel={'Revoke access for ' + recipientName(row)} disabled={pending}
            style={{ minHeight: 44, justifyContent: 'center' }}
            onPress={() => Alert.alert('Revoke fitting access?', 'Remove the grant for ' + recipientName(row) + '?', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Revoke', style: 'destructive', onPress: () => void respond(row.id, 'REVOKE') },
            ])}><AppText variant="smallBold">Revoke access</AppText></Pressable>
        </View>
      ))}
      <AppText variant="smallBold">Incoming requests</AppText>
      {access.incoming.length === 0 ? <AppText variant="small">No pending requests.</AppText> : access.incoming.map((row) => (
        <View key={row.id} style={{ gap: 4 }}>
          <AppText variant="smallBold">{recipientName(row)}</AppText>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={'Approve request for ' + recipientName(row)} disabled={pending}
              style={{ minHeight: 44, justifyContent: 'center' }}
              onPress={() => Alert.alert('Approve fitting access?', 'Share your fittings with ' + recipientName(row) + '?', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Approve', onPress: () => void respond(row.id, 'APPROVE') },
              ])}><AppText variant="smallBold">Approve</AppText></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={'Decline request for ' + recipientName(row)} disabled={pending}
              style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => void respond(row.id, 'REJECT')}><AppText variant="smallBold">Decline</AppText></Pressable>
          </View>
        </View>
      ))}
    </>}
  </View>;
}
