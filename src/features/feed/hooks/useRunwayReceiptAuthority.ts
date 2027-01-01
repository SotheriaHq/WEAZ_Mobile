import { useCallback,useEffect,useRef,useState } from 'react';
import { currentRunwayEligibility,scheduleRunwayEligibilityExpiry } from '../utils/runwayWarmRefresh';

type Row={collectionId:string};
type Timers={clock:()=>number;schedule:(callback:()=>void,delay:number)=>unknown;cancel:(ticket:unknown)=>void};
type Inputs<T extends Row>={current:()=>boolean;getRows:()=>readonly T[];known:Map<string,number>;ready:boolean;committedRevision:number;committedRows:readonly T[];onExpired:(ids:string[])=>void;timers?:Timers};
// Exact actor/feed and DTO receipt are checked every time a callback executes,
// not just when a cell mounts. A same-ID replacement never reauthorizes an old
// callback or media. Only one receipt-window expiry timer is armed.
export function useRunwayReceiptAuthority<T extends Row>(input:Inputs<T>){
  // Capture the scope predicate/row getter in the callback closure so old
  // screen/session callbacks cannot borrow a new actor's authority.
  const {current,getRows,known,ready,committedRows,committedRevision,onExpired,timers}=input;
  const [expiryRevision,setExpiryRevision]=useState(0);
  const canAct=useCallback((item:T|null|undefined)=>!!item&&current()&&getRows().find(row=>row.collectionId===item.collectionId)===item&&currentRunwayEligibility(known,item.collectionId,timers?.clock()),[current,getRows,known,timers]);
  const callbacks=useRef({current,onExpired});
  callbacks.current={current,onExpired};
  useEffect(()=>{
    if(!ready||!current())return;
    // An old timer's own scope predicate remains authoritative even if a new
    // scope renders before passive cleanup.
    return scheduleRunwayEligibilityExpiry(known,ids=>{
      if(!current()||!callbacks.current.current())return;
      callbacks.current.onExpired(ids);
      setExpiryRevision(value=>value+1);
    },timers?.clock,timers?.schedule,timers?.cancel,current);
  },[ready,current,known,committedRows,committedRevision,expiryRevision,timers]);
  return {canAct,expiryRevision};
}

// Bootstrap is an actual screen lifetime action, not a callback-identity
// effect. An unready/hidden scope can become eligible later, once. A failed
// launch is retried explicitly, not repeatedly by navigation callbacks.
export function useRunwayBootstrap(input:{scope:object;ready:boolean;foreground:boolean;current:()=>boolean;start:()=>void}){
  const attempted=useRef(new WeakSet<object>());
  const {scope,ready,foreground,current,start}=input;
  useEffect(()=>{
    if(!ready||!foreground||!current()||attempted.current.has(scope))return;
    attempted.current.add(scope);
    start();
  },[scope,ready,foreground,current,start]);
}
