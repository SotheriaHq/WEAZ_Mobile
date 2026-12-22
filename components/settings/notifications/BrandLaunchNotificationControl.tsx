import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { apiClient, getApiSecurityIdentity, getApiSessionScope, type SessionRequestConfig } from '@/src/api/httpClient';
import { getActiveBrandMembership } from '@/src/auth/brandAccess';
import { useAuth } from '@/src/auth/AuthContext';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { SettingsSectionHeading } from '@/components/settings/SettingsSectionHeading';
import { NotificationToggleRow } from './NotificationSettingsParts';
import type { NotificationToggle } from '@/src/notifications/notificationSections';

const item: NotificationToggle = {
  id: 'brand-launch-send', label: 'Notify patched shoppers about launches',
  description: 'Send launch alerts only to patched shoppers who opted in.',
  section: 'collections', key: 'followedBrandLaunches',
};

function enabledFrom(response: { data: { enabled?: unknown; data?: { enabled?: unknown } } }): boolean {
  const enabled = (response.data?.data ?? response.data)?.enabled;
  if (typeof enabled !== 'boolean') throw new Error('Invalid launch notification setting');
  return enabled;
}

function currentSession() {
  const authScope = getApiSessionScope();
  const identity = getApiSecurityIdentity();
  const config: SessionRequestConfig = { _authScope: authScope, ...(identity ? { _securityIdentity: identity } : {}) };
  return { config, isCurrent: () => getApiSessionScope() === authScope && getApiSecurityIdentity() === identity };
}

function OwnerControl({ brandId }: { brandId: string }) {
  const [value, setValue] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scope = useRef<{ signal: AbortSignal; session: ReturnType<typeof currentSession> } | null>(null);
  const inFlight = useRef(false);
  const endpoint = '/brands/' + encodeURIComponent(brandId) + '/launch-notifications';

  const reload = useCallback(async (request: NonNullable<typeof scope.current>, saveUnconfirmed = false) => {
    const { signal, session } = request;
    if (signal.aborted || !session.isCurrent()) return;
    setLoading(true);
    setError(null);
    try {
      const next = enabledFrom(await apiClient.get(endpoint, { ...session.config, signal }));
      if (!signal.aborted && session.isCurrent()) {
        setValue(next);
        if (saveUnconfirmed) setError('The save wasn’t confirmed. The current setting is shown.');
      }
    } catch {
      if (!signal.aborted && session.isCurrent()) {
        setValue(null);
        setError(saveUnconfirmed ? 'The save wasn’t confirmed and the setting could not be reloaded.' : 'Unable to load the launch setting.');
      }
    } finally {
      if (!signal.aborted && session.isCurrent()) setLoading(false);
    }
  }, [endpoint]);

  useFocusEffect(useCallback(() => {
    const current = new AbortController();
    const request = { signal: current.signal, session: currentSession() };
    scope.current = request;
    inFlight.current = false;
    setSaving(false);
    setValue(null);
    void reload(request);
    return () => current.abort();
  }, [reload]));

  const save = async (next: boolean) => {
    const current = scope.current;
    if (!current || current.signal.aborted || !current.session.isCurrent() || loading || inFlight.current || value === null) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = enabledFrom(await apiClient.patch(endpoint, { enabled: next }, { ...current.session.config, signal: current.signal }));
      if (!current.signal.aborted && current.session.isCurrent()) setValue(result);
    } catch {
      if (!current.signal.aborted && current.session.isCurrent()) await reload(current, true);
    } finally {
      if (!current.signal.aborted && current.session.isCurrent()) {
        inFlight.current = false;
        setSaving(false);
      }
    }
  };

  return <View style={{ gap: 8 }}>
    <SettingsSectionHeading title="Brand launch alerts" />
    {loading && value === null ? <AppText variant="captionRegular" tone="muted">Loading launch setting…</AppText> : null}
    {value !== null ? <NotificationToggleRow item={item} value={value} pending={saving || loading} onToggle={(_, next) => void save(next)} /> : null}
    {error ? <AppText variant="captionRegular" accessibilityLiveRegion="polite">{error}</AppText> : null}
    {value === null && !loading ? <Button title="Retry" variant="secondary" onPress={() => { if (scope.current) void reload(scope.current); }} /> : null}
  </View>;
}

export default function BrandLaunchNotificationControl() {
  const { user, status } = useAuth();
  const membership = getActiveBrandMembership(user);
  if (status !== 'authenticated' || !user?.id || membership?.status !== 'ACTIVE' || membership.role !== 'OWNER') return null;
  return <OwnerControl key={user.id + ':' + membership.brandId} brandId={membership.brandId} />;
}
