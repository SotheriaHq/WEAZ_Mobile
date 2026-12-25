import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { brandApi } from '@/src/api/BrandApi';
import { apiClient, getApiEnvironmentKey } from '@/src/api/httpClient';
import { getMediaSessionEpoch, subscribeMediaSession } from '@/src/utils/mediaUrlSession';
import { getMediaUrlExpiryMs, getMediaUrlIdentity, isRenewableMediaUrl, isUsableMediaUrl } from '@/src/utils/mediaUrlPolicy';

type Slot = 'avatar' | 'banner' | 'card';
export type OwnerMedia = { actorId?: string | null; subjectId?: string | null; workspaceId?: string | null; fileId?: string | null; slot: Slot; fallbackUri?: string | null; sourceUri?: string | null; revision?: string | null; enabled?: boolean; authorizedOwnerFallback?: boolean };
type PublicProof = { uri: string; checkedAt: number; epoch: number };
type Result = { key: string; proof: PublicProof | null; denied?: boolean };
const proofCache = new Map<string, PublicProof>();
const deniedCache=new Map<string,{epoch:number;until:number}>();
let proofVersion=0;
const proofListeners=new Set<()=>void>();
const subscribeProof=(listener:()=>void)=>{proofListeners.add(listener);return()=>{proofListeners.delete(listener);};};
const getProofVersion=()=>proofVersion;
const notifyProof=()=>{proofVersion++;for(const listener of proofListeners)listener();};
const freshMs = 4 * 60_000;
const validId = (value?: string | null) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const validUri = (uri?: string | null) => Boolean(uri && /^https:\/\//i.test(uri) && isUsableMediaUrl(uri, Date.now(), 0));

/** Current public endpoint proof; no signed address or private data is persisted. */
export function publicOwnerMediaKey({ actorId, subjectId, workspaceId, fileId, slot, sourceUri, revision, enabled = true }: OwnerMedia): string | null {
  const sourceIdentity = sourceUri && isRenewableMediaUrl(sourceUri) ? getMediaUrlIdentity(sourceUri) : null;
  if (!enabled || !(actorId === 'guest' || validId(actorId)) || !validId(subjectId) || (!validId(fileId) && !sourceIdentity)) return null;
  if(fileId && !validId(fileId)) return null;
  if (workspaceId && !validId(workspaceId)) return null;
  return JSON.stringify(['public-media-v2', getApiEnvironmentKey(), actorId, workspaceId ?? null, subjectId, fileId, slot,
    sourceIdentity, revision ?? null]);
}
const hardExpiry = (proof:PublicProof) => Math.min(proof.checkedAt + freshMs, getMediaUrlExpiryMs(proof.uri) ?? Infinity);
const refreshAt = (proof:PublicProof) => hardExpiry(proof) - Math.min(30_000, Math.max(1000, (hardExpiry(proof)-proof.checkedAt)/4));
function readProof(key: string | null, epoch: number): PublicProof | null {
  if (!key) return null;
  const proof = proofCache.get(key);
  return proof && proof.epoch === epoch && Date.now() < hardExpiry(proof) && validUri(proof.uri) ? proof : null;
}

type BatchEntry={fileId:string;epoch:number;environment:string;resolve:(url:string|null)=>void;reject:(error:unknown)=>void};
const queued:BatchEntry[]=[];
const pending=new Map<string,Promise<string|null>>();
let batchTimer:ReturnType<typeof setTimeout>|null=null;
function flushBatch(){
  batchTimer=null;
  const entries=queued.splice(0);const groups=new Map<string,BatchEntry[]>();
  for(const entry of entries){
    if(entry.epoch!==getMediaSessionEpoch()||entry.environment!==getApiEnvironmentKey()){entry.resolve(null);continue;}
    const groupKey=`${entry.epoch}:${entry.environment}`;groups.set(groupKey,[...(groups.get(groupKey)??[]),entry]);
  }
  for(const group of groups.values())for(let index=0;index<group.length;index+=50){
    const chunk=group.slice(index,index+50);
    void apiClient.post('/uploads/public-urls',{fileIds:chunk.map(entry=>entry.fileId)},{headers:{'Cache-Control':'no-cache'}}).then(response=>{
      const payload=response.data?.data??response.data;const rows=Array.isArray(payload?.items)?payload.items:[];
      const urls=new Map(rows.map((row:{fileId:string;url:string|null})=>[row.fileId,row.url]));
      for(const entry of chunk){const uri=urls.get(entry.fileId);entry.resolve(entry.epoch===getMediaSessionEpoch()&&entry.environment===getApiEnvironmentKey()&&typeof uri==='string'&&validUri(uri)?uri:null);}
    }).catch(error=>{for(const entry of chunk)entry.reject(error);});
  }
}
/** One lightweight public-only batch per visible wave; no per-card GET storm. */
function requestPublicFile(fileId:string):Promise<string|null>{
  const epoch=getMediaSessionEpoch(),environment=getApiEnvironmentKey();const key=JSON.stringify([epoch,environment,fileId]);
  const existing=pending.get(key);if(existing)return existing;
  if(pending.size>=256)return Promise.resolve(null);
  const promise=new Promise<string|null>((resolve,reject)=>{queued.push({fileId,epoch,environment,resolve,reject});if(!batchTimer)batchTimer=setTimeout(flushBatch,12);});
  pending.set(key,promise);void promise.finally(()=>{if(pending.get(key)===promise)pending.delete(key);}).catch(()=>undefined);return promise;
}

export function usePublicOwnerMedia(args: OwnerMedia) {
  const key = publicOwnerMediaKey(args);
  const epoch = useSyncExternalStore(subscribeMediaSession,getMediaSessionEpoch,getMediaSessionEpoch);
  useSyncExternalStore(subscribeProof,getProofVersion,getProofVersion);
  const [pulse,setPulse] = useState(0);
  const [,setResult] = useState<Result|null>(null);
  const deniedEntry=key?deniedCache.get(key):null;
  const denied=Boolean(deniedEntry?.epoch===epoch && deniedEntry.until>Date.now());
  const proof = denied ? null : readProof(key,epoch);
  useEffect(()=>{const subscription=AppState.addEventListener('change',state=>{if(state==='active')setPulse(value=>value+1);});return()=>subscription.remove();},[]);
  useEffect(()=>{
    if(!proof)return;
    const now=Date.now();const nextAt=refreshAt(proof)>now?refreshAt(proof):hardExpiry(proof);
    const timeout=setTimeout(()=>setPulse(value=>value+1),Math.max(1,nextAt-now));
    return()=>clearTimeout(timeout);
  },[proof]);
  const sourceIdentity=args.sourceUri&&isRenewableMediaUrl(args.sourceUri)?getMediaUrlIdentity(args.sourceUri):null;
  useEffect(()=>{
    if (!key || (!args.fileId && !sourceIdentity)) return;
    let cancelled=false;let retry:ReturnType<typeof setTimeout>|null=null;
    const cached=readProof(key,epoch);
    if(cached && Date.now()<refreshAt(cached)){setResult({key,proof:cached});return;}
    const currentEnvironment=getApiEnvironmentKey();
    // An exact variant URL resolves through the existing source-batch endpoint;
    // profile file-only media uses the existing public-file batch endpoint.
    const request=sourceIdentity&&args.sourceUri
      ? brandApi.getSignedMediaSourceUrl(args.sourceUri,{forceRefresh:true,allowSignedFallback:false})
      : requestPublicFile(args.fileId!);
    const current=()=>!cancelled&&epoch===getMediaSessionEpoch()&&currentEnvironment===getApiEnvironmentKey();
    void request.then(uri=>{
      if(!current())return;
      if(!uri||!validUri(uri)){proofCache.delete(key);deniedCache.set(key,{epoch,until:Date.now()+freshMs});while(deniedCache.size>128)deniedCache.delete(deniedCache.keys().next().value!);notifyProof();setResult({key,proof:null,denied:true});return;}
      const next={uri,checkedAt:Date.now(),epoch};proofCache.delete(key);proofCache.set(key,next);deniedCache.delete(key);notifyProof();
      while(proofCache.size>128)proofCache.delete(proofCache.keys().next().value!);
      setResult({key,proof:next});
    }).catch(()=>{
      if(!current())return;
      const stillValid=readProof(key,epoch);
      setResult({key,proof:stillValid});
      if(stillValid)retry=setTimeout(()=>setPulse(value=>value+1),Math.min(15_000,Math.max(1000,hardExpiry(stillValid)-Date.now())));
    });
    return()=>{cancelled=true;if(retry)clearTimeout(retry);};
  },[key,epoch,args.fileId,sourceIdentity,pulse]);
  const fallbackAllowed=(args.authorizedOwnerFallback !== false || (!denied && !(key && proofCache.get(key)?.epoch===epoch && !proof))) && (validUri(args.fallbackUri) || (args.authorizedOwnerFallback !== false && Boolean(args.fallbackUri && /^(?:file:|content:|asset:|data:image\/)/i.test(args.fallbackUri))));
  return {
    uri: proof?.uri ?? (fallbackAllowed?args.fallbackUri??null:null),
    // The path (not bearer query) identifies immutable asset/version/variant bytes.
    cacheKey: proof && key ? JSON.stringify([key,getMediaUrlIdentity(proof.uri)]) : null,
    renderKey: JSON.stringify([epoch,key,args.actorId??null,args.workspaceId??null,args.subjectId??null,args.fileId??null,args.slot,args.revision??null,sourceIdentity,proof?getMediaUrlIdentity(proof.uri):null]),
    denied,
  };
}
