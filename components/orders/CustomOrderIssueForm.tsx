import { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { BuyerOrdersApi, type BuyerCustomOrderDetail } from '@/src/api/BuyerOrdersApi';
import MessagingApi from '@/src/api/MessagingApi';
import { getApiSecurityIdentity, getApiSessionScope, type SessionRequestConfig } from '@/src/api/httpClient';
import { approvedPhotoType, canReportCustomIssue, collectCustomIssuePhotoIds, MAX_CUSTOM_ISSUE_PHOTOS, type CustomIssueType } from '@/src/features/orders/buyerCustomIssue';
import { useTheme } from '@/src/theme/ThemeProvider';

type Photo = { uri: string; name: string; type: string; id?: string };
const options: Array<{ value: CustomIssueType; label: string }> = [
  { value: 'MEASUREMENT_NON_COMPLIANCE', label: 'Measurements don’t match' },
  { value: 'MATERIAL_DEFECT', label: 'Material defect' },
  { value: 'UNFINISHED_WORK', label: 'Unfinished work' },
  { value: 'WRONG_ITEM', label: 'Wrong item' },
  { value: 'OTHER', label: 'Other' },
];

export default function CustomOrderIssueForm({ order, onSubmitted, onRefresh }: {
  order: BuyerCustomOrderDetail;
  onSubmitted: (detail: BuyerCustomOrderDetail) => void;
  onRefresh: () => void;
}) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const [issueType, setIssueType] = useState<CustomIssueType>('OTHER');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const scope = useRef({ number: getApiSessionScope(), identity: getApiSecurityIdentity() });
  const active = useRef(true);
  const request = useRef<AbortController | null>(null);
  const latest = useRef(order);
  latest.current = order;
  const sessionActive = () => active.current && getApiSessionScope() === scope.current.number && getApiSecurityIdentity() === scope.current.identity;
  const stillAllowed = () => sessionActive() && canReportCustomIssue(latest.current);
  const eligible = canReportCustomIssue(order, now);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; request.current?.abort(); };
  }, []);
  useEffect(() => {
    if (order.status !== 'DELIVERED_PENDING_BUYER_CONFIRMATION' || !order.buyerAcceptanceWindowEndsAt) return;
    const remaining = Date.parse(order.buyerAcceptanceWindowEndsAt) - Date.now();
    if (!Number.isFinite(remaining) || remaining < 0) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(remaining + 1, 2147483647));
    return () => clearTimeout(timer);
  }, [order.status, order.buyerAcceptanceWindowEndsAt, now]);

  const pick = async () => {
    if (request.current || !stillAllowed() || photos.length >= MAX_CUSTOM_ISSUE_PHOTOS) return;
    const controller = new AbortController();
    request.current = controller;
    setError(null); setBusy(true);
    try {
      const chosen = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: MAX_CUSTOM_ISSUE_PHOTOS - photos.length });
      if (chosen.canceled || !stillAllowed() || controller.signal.aborted) return;
      const selected = chosen.assets.flatMap((asset, index) => {
        const type = asset.mimeType;
        if (!type || !approvedPhotoType(type)) return [];
        const fallback = type === 'image/jpeg' ? 'jpg' : type.split('/')[1];
        return [{ uri: asset.uri, name: asset.fileName || `evidence-${index + 1}.${fallback}`, type }];
      });
      setPhotos((old) => [...old, ...selected.filter((photo) => !old.some((entry) => entry.uri === photo.uri))].slice(0, MAX_CUSTOM_ISSUE_PHOTOS));
      if (selected.length !== chosen.assets.length) setError('Choose JPEG, PNG, or WebP photos.');
    } catch {
      if (sessionActive()) setError('Could not open photos. Try again.');
    } finally {
      if (request.current === controller) request.current = null;
      if (sessionActive()) setBusy(false);
    }
  };

  const submit = async () => {
    if (request.current || !stillAllowed() || !description.trim() || !photos.length || uncertain) return;
    const controller = new AbortController();
    request.current = controller;
    const config: SessionRequestConfig = {
      signal: controller.signal, _authScope: scope.current.number,
      ...(scope.current.identity ? { _securityIdentity: scope.current.identity } : {}),
    };
    setError(null); setBusy(true);
    let dispatched = false;
    try {
      const photoFileIds = await collectCustomIssuePhotoIds(photos, stillAllowed, async (photo) => {
        const attachment = await MessagingApi.uploadMessageAttachment(photo, config);
        if (!stillAllowed()) throw new Error('The order or session changed');
        setPhotos((old) => old.map((entry) => entry.uri === photo.uri ? { ...entry, id: attachment.id } : entry));
        return attachment.id;
      });
      if (!stillAllowed()) return;
      dispatched = true;
      const result = await BuyerOrdersApi.reportCustomIssue(order.id, { issueType, description: description.trim(), evidenceJson: { photoFileIds } }, config);
      if (sessionActive() && !controller.signal.aborted) {
        setFinished(true); setPhotos([]); setDescription(''); onSubmitted(result);
      }
    } catch (error) {
      if (!sessionActive() || controller.signal.aborted) return;
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (dispatched && (!status || status >= 500)) {
        setUncertain(true);
        setError('The report wasn’t confirmed. Refresh the order before taking another action.');
        onRefresh();
      } else if (dispatched && status === 400) {
        setError('The order or an attached photo could not be confirmed. Check the photos or refresh the order.');
      } else {
        setError('Could not send the report. Check your photos and try again.');
      }
    } finally {
      if (request.current === controller) request.current = null;
      if (sessionActive()) setBusy(false);
    }
  };

  if (finished) return <AppText accessibilityLiveRegion="polite">Issue reported. ARU will review it here.</AppText>;
  if (!eligible && !open) return null;
  if (!open) return <Button title="Report an issue" variant="secondary" onPress={() => { if (stillAllowed()) setOpen(true); }} />;
  return <View style={{ gap: 10, padding: 12, borderWidth: 1, borderRadius: 12, borderColor: theme.colors.border }}>
    <AppText>Report an issue</AppText>
    {!eligible ? <AppText accessibilityLiveRegion="polite">This order is outside the reporting window.</AppText> : <>
      <AppText>Choose the issue</AppText>
      {options.map(({ value, label }) => <Pressable key={value} accessibilityRole="radio"
        accessibilityState={{ checked: value === issueType, disabled: busy || uncertain }} disabled={busy || uncertain}
        onPress={() => setIssueType(value)} style={{ minHeight: 44, justifyContent: 'center', borderRadius: 8, paddingHorizontal: 9, backgroundColor: value === issueType ? theme.colors.primarySoft : theme.colors.surfaceAlt }}>
        <AppText>{label}</AppText>
      </Pressable>)}
      <TextInput accessibilityLabel="Describe the issue" placeholder="Describe the issue" multiline
        value={description} onChangeText={setDescription} editable={!busy && !uncertain}
        style={{ minHeight: 72, padding: 10, color: theme.colors.text, backgroundColor: theme.colors.surfaceAlt, borderRadius: 8, textAlignVertical: 'top' }} />
      <AppText>Add one to three private photos for ARU’s review.</AppText>
      {photos.map((photo, index) => <Button key={photo.uri} title={`Remove photo ${index + 1}`} variant="secondary"
        disabled={busy || uncertain} onPress={() => setPhotos((old) => old.filter((p) => p.uri !== photo.uri))} />)}
      <Button title={`Add photos (${photos.length}/${MAX_CUSTOM_ISSUE_PHOTOS})`} variant="secondary"
        disabled={busy || uncertain || photos.length >= MAX_CUSTOM_ISSUE_PHOTOS} onPress={() => void pick()} />
      <Button title={busy ? 'Working…' : 'Send report'} disabled={busy || uncertain || !description.trim() || !photos.length} onPress={() => void submit()} />
      {uncertain && <Button title="Refresh order" variant="secondary" onPress={onRefresh} />}
    </>}
    {error && <AppText accessibilityRole="alert" accessibilityLiveRegion="polite" tone="danger">{error}</AppText>}
    <Button title="Close" variant="secondary" disabled={busy} onPress={() => setOpen(false)} />
  </View>;
}
