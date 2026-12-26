import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { brandFinanceApi, type PayoutChallenge } from '@/src/api/BrandFinanceApi';
import {
  parsePayoutAmount,
  payoutAmountError,
  quickPayoutAmounts,
} from '@/src/features/payouts/payoutAmount';
import { tokens } from '@/src/styles/tokens';

type Step = 'amount' | 'review' | 'code' | 'submitted';

type Props = {
  visible: boolean;
  brandId: string;
  available: number;
  format: (amount: number) => string;
  onClose: () => void;
  /** Called once the emailed code is accepted, so the screen can refresh. */
  onRequested: () => void;
};

const CODE_LENGTH = 6;

/** The server's own words, or a plain fallback. Never a raw payload. */
function errorMessage(error: any, fallback: string): string {
  const data = error?.response?.data;
  const code = data?.code ?? data?.data?.code;
  if (code === 'PAYOUT_RECIPIENT_INACTIVE') {
    return 'Your bank account is saved, but it is not set up to receive transfers yet. Open payout settings and press Resync account to finish.';
  }
  const message = data?.message ?? data?.data?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
}

/**
 * Request payout, as a sheet: choose an amount, review it, confirm with the
 * emailed code, then see it submitted. Nothing moves until the code is
 * accepted, and ARU still approves each payout before it is sent.
 */
export function PayoutRequestSheet({ visible, brandId, available, format, onClose, onRequested }: Props) {
  const [step, setStep] = useState<Step>('amount');
  const [amountText, setAmountText] = useState('');
  const [touched, setTouched] = useState(false);
  const [challenge, setChallenge] = useState<PayoutChallenge | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setStep('amount');
    setAmountText('');
    setTouched(false);
    setChallenge(null);
    setCode('');
    setError(null);
  }, [visible]);

  const amount = parsePayoutAmount(amountText);
  const amountProblem = payoutAmountError(amount, available, format);
  const quickAmounts = useMemo(() => quickPayoutAmounts(available), [available]);

  const pick = useCallback((value: number) => {
    setAmountText(String(value));
    setTouched(true);
  }, []);

  const sendRequest = useCallback(async () => {
    if (amount === null || amountProblem) return;
    setBusy(true);
    setError(null);
    try {
      const next = await brandFinanceApi.requestPayout(brandId, amount);
      setChallenge(next);
      setCode('');
      setStep('code');
    } catch (err) {
      setError(errorMessage(err, 'The payout request could not be started.'));
    } finally {
      setBusy(false);
    }
  }, [amount, amountProblem, brandId]);

  const confirm = useCallback(async () => {
    if (code.length !== CODE_LENGTH) return;
    setBusy(true);
    setError(null);
    try {
      await brandFinanceApi.confirmPayoutRequest(brandId, code);
      setStep('submitted');
      onRequested();
    } catch (err) {
      setError(errorMessage(err, 'That code could not be confirmed.'));
    } finally {
      setBusy(false);
    }
  }, [brandId, code, onRequested]);

  const title = step === 'amount' ? 'Request payout'
    : step === 'review' ? 'Review payout'
      : step === 'code' ? 'Confirm with the emailed code'
        : 'Payout requested';

  return (
    <AppBottomSheet visible={visible} title={title} onClose={onClose} showCloseButton keyboardBehavior="auto">
      <View style={styles.body}>
        {step === 'amount' ? (
          <>
            <AppText variant="caption" tone="secondary">Available to pay out: {format(available)}</AppText>
            <View style={styles.chips}>
              {quickAmounts.map((value) => (
                <Chip key={value} label={format(value)} selected={amount === value} onPress={() => pick(value)} />
              ))}
              <Chip label="Max" selected={amount === available} onPress={() => pick(available)} />
            </View>
            <Input
              label="Payout amount"
              keyboardType="decimal-pad"
              value={amountText}
              onChangeText={(text) => { setAmountText(text); setTouched(true); }}
              error={touched ? amountProblem ?? undefined : undefined}
            />
            <Button title="Continue" variant="brand" disabled={Boolean(amountProblem)} onPress={() => setStep('review')} />
          </>
        ) : null}

        {step === 'review' && amount !== null ? (
          <>
            <ReviewRow label="Amount" value={format(amount)} />
            <ReviewRow label="Fee" value={format(0)} />
            <ReviewRow label="You receive" value={format(amount)} />
            <ReviewRow label="To" value="Your saved payout bank account" />
            <ReviewRow label="When" value="Sent to your bank after ARU approves the request" />
            {error ? <AppText variant="caption" tone="danger">{error}</AppText> : null}
            <View style={styles.actions}>
              <Button title="Change amount" variant="secondary" disabled={busy} onPress={() => { setError(null); setStep('amount'); }} />
              <Button title="Continue" variant="brand" loading={busy} disabled={busy} onPress={() => void sendRequest()} />
            </View>
          </>
        ) : null}

        {step === 'code' && challenge ? (
          <>
            <AppText variant="body">
              We emailed a {CODE_LENGTH}-digit code to {challenge.emailHint}. Enter it to request {format(challenge.amount)}.
            </AppText>
            <Input
              label="Confirmation code"
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={CODE_LENGTH}
              value={code}
              onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, CODE_LENGTH))}
              error={error ?? undefined}
            />
            <View style={styles.actions}>
              <Button title="Send a new code" variant="secondary" disabled={busy} onPress={() => void sendRequest()} />
              <Button title="Confirm payout" variant="brand" loading={busy}
                disabled={busy || code.length !== CODE_LENGTH} onPress={() => void confirm()} />
            </View>
            <AppText variant="caption" tone="secondary">
              Did not start this payout? Do not enter the code. Change your password instead.
            </AppText>
          </>
        ) : null}

        {step === 'submitted' ? (
          <>
            <AppText variant="body">
              Your payout request is in. ARU reviews it, then sends it to your bank. You can follow it in Payout history below.
            </AppText>
            <Button title="Done" variant="brand" onPress={onClose} />
          </>
        ) : null}
      </View>
    </AppBottomSheet>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" tone="secondary">{label}</AppText>
      <AppText variant="bodyStrong" style={styles.rowValue}>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: tokens.spacing.md, paddingBottom: tokens.spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
  actions: { flexDirection: 'row', gap: tokens.spacing.sm, justifyContent: 'flex-end', flexWrap: 'wrap' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: tokens.spacing.md },
  rowValue: { flexShrink: 1, textAlign: 'right' },
});
