// Stable presentation is separate from a fresh ranked session. A first page is
// not an exhaustive visibility list; only explicit resume failure proves the
// requested anchor is unavailable. Never persist this presentation window.
export type RunwayResumeStatus = 'RESTORED' | 'UNAVAILABLE';
type Identified = { collectionId: string };
export type WarmRunwayPlan<T> = { kind:'hold'|'merge'|'replace'; items:T[]; index:number; anchorUnavailable:boolean; useFreshCursor:boolean; invalidatedId?:string };
export const RUNWAY_LIVE_ELIGIBILITY_MS = 5 * 60_000;

export function currentRunwayEligibility(known:ReadonlyMap<string,number>,id:string,now=Date.now()) {
  const at=known.get(id);
  return typeof at==='number' && at<=now && now-at<RUNWAY_LIVE_ELIGIBILITY_MS;
}
export function rememberRunwayEligibility<T extends Identified>(known:Map<string,number>,rows:readonly T[],now=Date.now()) {
  for(const row of rows) known.set(row.collectionId,now);
}
export function pruneRunwayEligibility<T extends Identified>(known:Map<string,number>,rows:readonly T[]) {
  const ids=new Set(rows.map(row=>row.collectionId));
  for(const id of known.keys()) if(!ids.has(id)) known.delete(id);
}
export function runwayMotionIdentity(scope:string,height:number,positionEpoch:number) {
  return JSON.stringify([scope,height,positionEpoch]);
}

// A caller may hold old rows as fixed geometry, but must render and act only
// on known eligible rows from this exact live viewer/scope. Fresh payloads
// replace matching rows without changing their positions.
export function planWarmRunwayRefresh<T extends Identified>(previous:readonly T[],incoming:readonly T[],
  activeIndex:number,requestedAnchor:string|null,resumeStatus:RunwayResumeStatus|undefined,pull=false):WarmRunwayPlan<T> {
  const fresh=[...new Map(incoming.map(row=>[row.collectionId,row])).values()].filter(row=>resumeStatus!=='UNAVAILABLE'||row.collectionId!==requestedAnchor);
  const active=previous[activeIndex]?.collectionId;
  if(pull||!active||!previous.length) return {kind:'replace',items:fresh,index:0,anchorUnavailable:resumeStatus==='UNAVAILABLE',useFreshCursor:true};
  if(requestedAnchor!==active) {
    const invalidatedId=requestedAnchor&&(resumeStatus==='UNAVAILABLE'||(resumeStatus==='RESTORED'&&!fresh.some(row=>row.collectionId===requestedAnchor)))?requestedAnchor:undefined;
    return {kind:'hold',items:[...previous],index:activeIndex,anchorUnavailable:false,useFreshCursor:false,invalidatedId};
  }
  const current=fresh.find(row=>row.collectionId===active);
  if(resumeStatus==='UNAVAILABLE'||(resumeStatus==='RESTORED'&&!current)){
    const eligible=fresh.filter(row=>row.collectionId!==active);
    // Choose the nearest freshly confirmed previous neighbour or first fresh
    // item; never leave a confirmed unavailable anchor on screen.
    let index=0;
    for(let distance=1;distance<previous.length;distance++){
      const near=[previous[activeIndex-distance],previous[activeIndex+distance]];
      const found=near.map(row=>row?eligible.findIndex(next=>next.collectionId===row.collectionId):-1).find(value=>value>=0);
      if(found!==undefined){index=found;break;}
    }
    return {kind:'replace',items:eligible,index,anchorUnavailable:true,useFreshCursor:true};
  }
  if(resumeStatus!=='RESTORED'||!current) return {kind:'hold',items:[...previous],index:activeIndex,anchorUnavailable:false,useFreshCursor:false};
  const freshById=new Map(fresh.map(row=>[row.collectionId,row]));
  const oldIds=new Set(previous.map(row=>row.collectionId));
  const samePositions=previous.map(row=>freshById.get(row.collectionId)??row);
  const unseen=fresh.filter(row=>!oldIds.has(row.collectionId));
  // Background refresh cannot grow the runway beyond thirty positions ahead.
  // Ordinary pagination stays responsible for additional user-driven rows.
  const tail=unseen.slice(0,Math.max(0,activeIndex+31-previous.length));
  return {kind:'merge',items:[...samePositions,...tail],index:activeIndex,anchorUnavailable:false,useFreshCursor:tail.length===unseen.length};
}

// One one-shot timer for the current receipt window. Re-arm only after the
// caller's expiry revision or a new committed fresh payload; no polling.
export function scheduleRunwayEligibilityExpiry(known:Map<string,number>,onExpired:(ids:string[])=>void,
  clock=Date.now,schedule:(callback:()=>void,delay:number)=>unknown=(callback,delay)=>setTimeout(callback,delay),
  cancel:(ticket:unknown)=>void=ticket=>clearTimeout(ticket as ReturnType<typeof setTimeout>),isCurrent=()=>true) {
  const oldest=Math.min(...known.values());
  if(!Number.isFinite(oldest))return ()=>{};
  let live=true;
  const ticket=schedule(()=>{
    if(!live||!isCurrent())return;
    const expired=[...known.keys()].filter(id=>!currentRunwayEligibility(known,id,clock()));
    for(const id of expired)known.delete(id);
    if(expired.length)onExpired(expired);
  },Math.max(0,oldest+RUNWAY_LIVE_ELIGIBILITY_MS-clock()));
  return ()=>{live=false;cancel(ticket);};
}

// Legacy geometry never authorizes a network anchor on a new process/scope.
// Only the captured durable checkpoint is consulted until a real response has
// committed, so an interrupted post-UNAVAILABLE cache write cannot revive it.
export function chooseRunwayRequestAnchor(input:{pull:boolean;bootstrap:boolean;checkpointAnchor:string|null;activeAnchor:string|null}){
  return input.pull?null:input.bootstrap?input.checkpointAnchor:input.activeAnchor??input.checkpointAnchor;
}
// One auto-revalidation per exact retained row receipt, even across a failed
// response. An explicit Retry is separate. Busy swipes/flight retain at most
// one exact pending receipt, discarded if activation has changed.
export function createRunwayActiveRetryFence<T extends Identified>(){
  let attempted=new WeakSet<T>(),pending:T|null=null;
  return {
    claim(row:T|null|undefined,eligible:boolean,busy:boolean,foreground=true):'none'|'start'|'queued'{
      if(!foreground||!row||eligible||attempted.has(row))return 'none';
      attempted.add(row);
      pending=busy?row:null;
      return busy?'queued':'start';
    },
    take(row:T|null|undefined,eligible:boolean,busy:boolean,foreground=true){
      if(!foreground)return false;
      if(!row||eligible||pending!==row){pending=null;return false;}
      if(busy)return false;
      pending=null;return true;
    },
    reset(){attempted=new WeakSet<T>();pending=null;},
  };
}

// Network failures on a warm inert row keep the list and exact offset; only
// a missing/empty actually committed window is replaced by the global error.
export function shouldShowRunwayGlobalError(error:unknown,committed:boolean,rows:number):error is string{
  return typeof error==='string'&&error.length>0&&(!committed||rows===0);
}
export function canUseRunwayPagination(feedKey:string,receiptKey:string|null,paintedKey:string|null,cursor:string|null,hasNext:boolean){
  return receiptKey===feedKey&&paintedKey===feedKey&&!!cursor&&hasNext;
}
