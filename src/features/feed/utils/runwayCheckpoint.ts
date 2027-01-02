// A tiny location checkpoint, independent of render/cache/media authority.
import type { FeedCacheIdentity } from '../api/feed.dto';
export type RunwayCheckpoint = { tag: string | null; anchorCollectionId: string; savedAt: number; revision: string };
export type RunwayCheckpointViewer = Pick<FeedCacheIdentity, 'apiEnvironmentKey' | 'userId' | 'securityIdentity'>;
type Storage = {getItem(key:string):Promise<string|null>;setItem(key:string,value:string):Promise<void>;
  getAllKeys():Promise<readonly string[]>;multiRemove(keys:readonly string[]):Promise<void>};
type StorageScope = {environment:string;securityIdentity:string|null};
const PREFIX='wiez.runway.checkpoint.v1.';
const TTL=24*60*60_000;
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
const validTag=(value:unknown):value is string|null=>value===null || (typeof value==='string'&&value.length>0&&value.length<=80&&!/[\u0000-\u001f\u007f]/.test(value));
function parse(value:string|null,now:number):RunwayCheckpoint|null{
  if(!value||value.length>1024)return null;
  try{
    const row=JSON.parse(value);
    if(!row||row.version!==1||!uuid(row.anchorCollectionId)||!validTag(row.tag)||!Number.isFinite(row.savedAt)||row.savedAt>now||now-row.savedAt>=TTL)return null;
    if(typeof row.revision!=='string'||!/^[a-z0-9:]{1,100}$/.test(row.revision)||Object.keys(row).sort().join(',')!=='anchorCollectionId,revision,savedAt,tag,version')return null;
    return {tag:row.tag,anchorCollectionId:row.anchorCollectionId,savedAt:row.savedAt,revision:row.revision};
  }catch{return null;}
}
export function createRunwayCheckpointStore(storage:Storage,currentScope:()=>StorageScope,clock=Date.now){
  let generation=0;
  let tail:Promise<unknown>=Promise.resolve();
  let serial=0;
  // Local record generation, not an authority token. Distinguishes same-anchor
  // and same-millisecond writes even across new process instances.
  const processRevision=Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2);
  const latest=new Map<string,number>();
  function key(viewer:RunwayCheckpointViewer):string|null{
    const current=currentScope();
    if(current.environment!==viewer.apiEnvironmentKey||typeof current.environment!=='string'||!current.environment||current.environment.length>512)return null;
    const identity=current.securityIdentity;
    if(viewer.securityIdentity!==identity)return null;
    if(viewer.userId===null){
      if(identity!==null)return null;
    }else{
      if(!uuid(viewer.userId)||typeof identity!=='string')return null;
      const [sub,sid,authVersion,role,extra]=identity.split(':');
      if(sub!==viewer.userId||!uuid(sid)||!/^\d{1,15}$/.test(authVersion??'')||!/^[A-Za-z]{1,32}$/.test(role??'')||extra!==undefined)return null;
    }
    // Identifier scope only; no JWT, signed URL, title, cursor or rendered row.
    return PREFIX+encodeURIComponent(JSON.stringify([current.environment,viewer.userId,identity]));
  }
  function enqueue<T>(work:()=>Promise<T>):Promise<T>{
    const next=tail.then(work,work);tail=next.catch(()=>undefined);return next;
  }
  async function read(viewer:RunwayCheckpointViewer):Promise<RunwayCheckpoint|null>{
    const id=key(viewer), started=generation;
    if(!id)return null;
    return enqueue(async()=>{
      if(started!==generation||key(viewer)!==id)return null;
      const raw=await storage.getItem(id);
      return started===generation&&key(viewer)===id?parse(raw,clock()):null;
    }).catch(()=>null);
  }
  async function persist(identity:FeedCacheIdentity,anchorCollectionId:string):Promise<boolean>{
    const id=key(identity),started=generation;
    if(!id||!uuid(anchorCollectionId)||!validTag(identity.tag))return false;
    const receipt=++serial;latest.set(id,receipt);
    const savedAt=clock();
    const revision=processRevision+':'+savedAt.toString(36)+':'+receipt.toString(36);
    const payload=JSON.stringify({version:1,tag:identity.tag,anchorCollectionId,savedAt,revision});
    return enqueue(async()=>{
      if(started!==generation||key(identity)!==id||latest.get(id)!==receipt)return false;
      // One native key transaction: no shared read/modify/write envelope. Ack means
      // native setItem completed; do not promise a killed in-flight write survived.
      await storage.setItem(id,payload);
      return started===generation&&key(identity)===id&&latest.get(id)===receipt;
    }).catch(()=>false).finally(()=>{if(latest.get(id)===receipt)latest.delete(id);});
  }
  async function consume(viewer:RunwayCheckpointViewer,expected:RunwayCheckpoint):Promise<boolean>{
    const id=key(viewer),started=generation;
    if(!id||!expected||!uuid(expected.anchorCollectionId)||!validTag(expected.tag)||!Number.isFinite(expected.savedAt)||
      typeof expected.revision!=='string'||!/^[a-z0-9:]{1,100}$/.test(expected.revision))return false;
    const receipt={tag:expected.tag,anchorCollectionId:expected.anchorCollectionId,savedAt:expected.savedAt,revision:expected.revision};
    // The captured cold response may be stale. Compare only inside the same
    // native-key queue, after every earlier save, and remove this exact record.
    return enqueue(async()=>{
      if(started!==generation||key(viewer)!==id)return false;
      const current=parse(await storage.getItem(id),clock());
      if(started!==generation||key(viewer)!==id||!current||
        current.revision!==receipt.revision||current.savedAt!==receipt.savedAt||
        current.tag!==receipt.tag||current.anchorCollectionId!==receipt.anchorCollectionId)return false;
      await storage.multiRemove([id]);
      return started===generation&&key(viewer)===id;
    }).catch(()=>false);
  }
  async function clear(preserveGuest = false):Promise<boolean>{
    // Only known credential-free cold bootstrap may retain the exact guest
    // location. All authenticated actor keys and other environments still purge.
    const scope=preserveGuest?currentScope():null;
    const guestKey=scope && scope.securityIdentity===null
      ? key({apiEnvironmentKey:scope.environment,userId:null,securityIdentity:null}) : null;
    generation+=1;latest.clear();
    return enqueue(async()=>{
      const keys=(await storage.getAllKeys()).filter(key=>key.startsWith(PREFIX)&&key!==guestKey);
      if(keys.length)await storage.multiRemove(keys);
      return true;
    }).catch(()=>false);
  }
  return {read,persist,consume,clear};
}
