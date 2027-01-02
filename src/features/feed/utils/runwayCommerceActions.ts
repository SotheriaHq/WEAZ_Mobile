import type { AuthStatus, AuthUser } from '@/src/auth/AuthContext';
import { isOwnCatalogueTarget, isBrandAccount } from '@/src/auth/brandAccess';
import type { MarketItem } from '@/src/types/market';
import { contentReferenceToParams } from '@/src/features/messaging/contentReference';

export function buildRunwayMessageTarget(user: AuthUser | null | undefined, status: AuthStatus, item: MarketItem) {
  if (status === 'loading' || !item.brandId?.trim() || !item.collectionId?.trim()) return null;
  if (status === 'authenticated' && (!user || /^(admin|superadmin)$/i.test(user.role ?? '') || isOwnCatalogueTarget(user,item.brandId,item.username))) return null;
  if (status === 'unauthenticated' && user) return null;
  return { pathname:'/messages/[threadId]' as const, params: {
    threadId:'resolve', brandId:item.brandId, runwayComposer:'focused',
    ...contentReferenceToParams({kind:'DESIGN', id:item.collectionId, title:item.collectionTitle}),
  }};
}

export function runwayPairedAction(user: AuthUser | null | undefined, status: AuthStatus, item: MarketItem, visible: boolean) {
  if (!visible) return {bag:false,message:false};
  const shopper = status === 'authenticated' && !!user && !isBrandAccount(user) && !/^(admin|superadmin)$/i.test(user.role ?? '') && !isOwnCatalogueTarget(user,item.brandId,item.username);
  return { bag:shopper && Boolean(item.viewerState?.canBag), message:!!buildRunwayMessageTarget(user,status,item) };
}
