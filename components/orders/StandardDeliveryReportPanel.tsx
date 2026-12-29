import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { isDeliveryReportSessionCurrent, readDeliveryReview, submitDeliveryProblem,
  type DeliveryProblem, type DeliveryReportSession, type DeliveryReviewState, type DeliveryReportReceipt } from '@/src/api/StandardDeliveryReportApi';

export function StandardDeliveryReportPanel({ orderId, buyerId, session, isCurrentRoute }: {
  orderId: string; buyerId: string; session: DeliveryReportSession; isCurrentRoute: () => boolean;
}) {
  const [snapshot, setSnapshot] = useState<DeliveryReviewState | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<DeliveryProblem | null>(null);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [receipt, setReceipt] = useState<DeliveryReportReceipt | null>(null);
  const mounted = useRef(false);
  const submitting = useRef(false);
  const current = () => mounted.current && isCurrentRoute() && isDeliveryReportSessionCurrent(buyerId, session);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    if (current()) void readDeliveryReview(orderId, buyerId, { ...session, signal: controller.signal })
      .then(result => { if (current() && !controller.signal.aborted) setSnapshot(result); })
      .catch(() => undefined);
    return () => { mounted.current = false; controller.abort(); };
  }, [orderId, buyerId, session._authScope, session._securityIdentity]);

  const eligible = snapshot?.status === 'SHIPPED' && snapshot.paymentStatus === 'PAID' &&
    snapshot.buyerConfirmedDeliveryAt === null && snapshot.hasActiveOrderDispute === false;
  const recheck = async () => {
    try {
      const fresh = await readDeliveryReview(orderId, buyerId, session);
      if (current()) setSnapshot(fresh);
    } catch { /* Unknown stays unknown; do not retry the report. */ }
  };
  const submit = async () => {
    if (!current() || !eligible || !reason || description.trim().length < 10 || description.trim().length > 2000 ||
        submitting.current || uncertain || receipt) return;
    submitting.current = true;
    setBusy(true);
    try {
      const result = await submitDeliveryProblem(orderId, buyerId, reason, description, session);
      if (!current()) return;
      if (!result) { setUncertain(true); void recheck(); return; }
      setReceipt(result);
      setOpen(false);
      setDescription('');
    } catch {
      if (current()) { setUncertain(true); void recheck(); }
    } finally {
      submitting.current = false;
      if (current()) setBusy(false);
    }
  };

  if (!isCurrentRoute() || !isDeliveryReportSessionCurrent(buyerId, session)) return null;
  if (receipt || snapshot?.hasActiveOrderDispute) return (
    <Card padding="lg">
      <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
        <AppText variant="subtitle">{receipt ? 'Delivery problem submitted for review' : 'An order issue is under review'}</AppText>
        <AppText variant="body">An authorized reviewer will assess the evidence. Confirming receipt does not resolve an open review.</AppText>
        {receipt?.finalReleaseAlreadyRecorded === true ? <AppText variant="body">A final settlement release was already recorded. The reviewer will assess the issue.</AppText> : null}
        {receipt?.finalReleaseAlreadyRecorded === null ? <AppText variant="body">Settlement status could not be confirmed.</AppText> : null}
        {receipt?.messagePosted === null ? <AppText variant="body">Your report is recorded, but an update in Messages could not be confirmed. Do not submit it again.</AppText> : null}
        <AppText variant="body">A refund is not automatically issued by submitting a report.</AppText>
      </View>
    </Card>
  );
  if (uncertain) return <Card padding="lg"><AppText variant="body">Submission could not be confirmed. Check whether an order issue is under review before submitting again. Do not retry automatically.</AppText></Card>;
  if (!eligible) return null;
  return <Card padding="lg"><View style={{ gap: 10 }}>
    {!open ? <Button fullWidth variant="outline" title="Report non-delivery or damage" onPress={() => setOpen(true)} /> : <>
      <AppText variant="subtitle">Report a delivery problem</AppText>
      <AppText variant="body">Tell us what happened. An authorized reviewer will assess your report; this does not automatically refund or release payment.</AppText>
      <Button title="Package not received" fullWidth variant={reason === 'NON_DELIVERY' ? 'primary' : 'outline'} disabled={busy} onPress={() => setReason('NON_DELIVERY')} />
      <Button title="Package damaged" fullWidth variant={reason === 'DAMAGE' ? 'primary' : 'outline'} disabled={busy} onPress={() => setReason('DAMAGE')} />
      <Input label="Describe the problem" value={description} onChangeText={setDescription} multiline maxLength={2000} editable={!busy} />
      <Button fullWidth title={busy ? 'Submitting…' : 'Submit for review'} onPress={submit} disabled={busy || !reason || description.trim().length < 10} />
      <Button fullWidth title="Cancel report" variant="ghost" disabled={busy} onPress={() => { setOpen(false); setReason(null); setDescription(''); }} />
    </>}
  </View></Card>;
}
