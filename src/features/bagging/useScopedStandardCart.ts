import { useCallback, useEffect, useRef, useState } from 'react';
import { MobileStoreApi, type CartState } from '@/src/api/StoreApi';
import { getApiSessionScope, getApiSecurityIdentity, type SessionRequestConfig } from '@/src/api/httpClient';
import { useAuth } from '@/src/auth/AuthContext';
import { cartLineQuantityBlocked } from './cartQuantity';

type Snapshot = {
  key: string;
  cart: CartState | null;
  state: 'loading' | 'ready' | 'error';
  error: string | null;
};

export function useScopedStandardCart(enabled: boolean, refreshKey = 0) {
  const auth = useAuth();
  const owner = auth.status === 'authenticated' ? auth.user?.id : null;
  const scope = getApiSessionScope();
  const identity = getApiSecurityIdentity();
  const key = owner ? JSON.stringify([owner, scope, identity]) : '';
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [mutation, setMutation] = useState<{key:string; id:string} | null>(null);
  const [mutationError, setMutationError] = useState<{key:string; message:string} | null>(null);
  const generation = useRef(0);
  const active = useRef(false);
  const inMutation = useRef(false);
  const current = useCallback(() => Boolean(enabled && owner && active.current && getApiSessionScope() === scope && getApiSecurityIdentity() === identity), [enabled, owner, scope, identity]);
  const config = useCallback((): SessionRequestConfig => ({ _authScope: scope, _securityIdentity: identity ?? undefined }), [scope, identity]);
  const refresh = useCallback(async () => {
    if (!current()) return false;
    const request = ++generation.current;
    const valid = () => current() && generation.current === request;
    setSnapshot(previous => ({key, cart: previous?.key === key ? previous.cart : null, state:'loading', error:null}));
    try {
      const cart = await MobileStoreApi.getCart(config());
      if (!valid()) return false;
      setSnapshot({key, cart, state:'ready', error:null});
      return true;
    } catch {
      if (valid()) setSnapshot(previous => ({key, cart: previous?.key === key ? previous.cart : null, state:'error', error:'Unable to confirm your bag. Refresh before checkout.'}));
      return false;
    }
  }, [current, config, key]);

  useEffect(() => {
    active.current = true;
    if (enabled && owner) void refresh();
    return () => { active.current = false; generation.current++; };
  }, [enabled, owner, refresh, refreshKey]);

  const scoped = snapshot?.key === key && enabled && owner ? snapshot : null;
  const cart = scoped?.cart ?? null;
  const blocked = Boolean(cart?.items.some(cartLineQuantityBlocked));
  const ready = scoped?.state === 'ready' && Boolean(cart) && !mutation;
  const change = useCallback(async (id:string, mode:'reduce'|'remove') => {
    if (!current() || !ready || inMutation.current) return;
    const line = cart?.items.find(item => item.id === id);
    if (!line) return;
    const limit = line.maxQuantity;
    if (mode === 'reduce' && (typeof limit !== 'number' || limit < 1 || !cartLineQuantityBlocked(line))) return;
    inMutation.current = true;
    setMutation({key,id});
    setMutationError(null);
    try {
      if (mode === 'reduce') await MobileStoreApi.updateCartQuantity(id, limit as number, config());
      else await MobileStoreApi.removeCartItem(id, config());
      if (current()) await refresh();
    } catch {
      if (current()) {
        setMutationError({key,message:'Could not confirm the change. Check your refreshed bag before trying again.'});
        await refresh();
      }
    } finally {
      inMutation.current = false;
      setMutation(null);
    }
  }, [current, ready, cart, key, config, refresh]);

  return {
    cart, key, current, config, refresh, change,
    loading: enabled && Boolean(owner) && (!scoped || scoped.state === 'loading'),
    error: scoped?.error ?? null,
    mutationError: mutationError?.key === key ? mutationError.message : null,
    mutatingId: mutation?.key === key ? mutation.id : null,
    blocked, canCheckout: Boolean(ready && !blocked),
  };
}
