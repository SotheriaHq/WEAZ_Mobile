/**
 * A cold refresh begins without an access token. The transport fences the
 * refresh response and persists its rotation atomically. Its caller must
 * likewise fence what happens AFTER that promise settles.
 */
export type RecoveryTransportSnapshot = { scope:number; access:string|null; refresh:string|null };
type RecoveryDependencies = {
  snapshot:()=>RecoveryTransportSnapshot;
  refresh:()=>Promise<string|null>;
  rejected:()=>boolean;
  signOut:()=>Promise<unknown>;
  validate:()=>Promise<boolean>;
  onCurrentAccess?:(snapshot:RecoveryTransportSnapshot)=>void;
};
export async function recoverScopedSession(deps:RecoveryDependencies):Promise<boolean>{
  const before=deps.snapshot();
  if(before.access) return deps.validate();
  if(!before.refresh) return false;
  let access:string|null=null;
  try { access=await deps.refresh(); } catch { /* transport rejection is checked only within the same lineage */ }
  const after=deps.snapshot();
  if(!access){
    if(after.scope===before.scope && after.refresh===before.refresh && !after.access && deps.rejected()) await deps.signOut();
    return false;
  }
  // Refresh-only bootstrap installs the first access identity, advancing the
  // transport scope once. A sign-in/exit advances its own transition scope and
  // must not inherit this completion, even if a shared refresh promise settles.
  if(after.scope!==before.scope+1 || after.access!==access || !after.refresh) return false;
  deps.onCurrentAccess?.(after);
  return deps.validate();
}
