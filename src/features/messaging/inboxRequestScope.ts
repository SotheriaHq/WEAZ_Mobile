export type InboxRequestScope = { live: boolean; scope: number; identity: string | null };

export function isInboxRequestCurrent(owner: InboxRequestScope, scope: number, identity: string | null): boolean {
  return owner.live && owner.scope === scope && owner.identity === identity;
}
