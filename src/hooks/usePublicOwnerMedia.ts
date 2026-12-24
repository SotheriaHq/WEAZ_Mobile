import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { brandApi } from '@/src/api/BrandApi';
import { env } from '@/src/config/env';
import { getMediaSessionEpoch, subscribeMediaSession } from '@/src/utils/mediaUrlSession';
import { getMediaUrlExpiryMs, MEDIA_URL_REFRESH_SKEW_MS, isUsableMediaUrl } from '@/src/utils/mediaUrlPolicy';

type Slot = 'avatar' | 'banner';
type OwnerMedia = { actorId?: string | null; subjectId?: string | null; fileId?: string | null; slot: Slot; fallbackUri?: string | null; enabled?: boolean };
type PublicProof = { uri: string; checkedAt: number; epoch: number };
const proofCache = new Map<string, PublicProof>();
const freshMs = 4 * 60_000;
const validId = (value?: string | null) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function publicOwnerMediaKey({ actorId, subjectId, fileId, slot, enabled = true }: OwnerMedia): string | null {
  if (!enabled || !validId(actorId) || !validId(subjectId) || !validId(fileId)) return null;
  return JSON.stringify(['owner-public-profile-v1', env.apiBaseUrl, actorId, subjectId, fileId, slot]);
}

function readProof(key: string | null, epoch: number): PublicProof | null {
  if (!key) return null;
  const proof = proofCache.get(key);
  return proof && proof.epoch === epoch && Date.now()-proof.checkedAt < freshMs && isUsableMediaUrl(proof.uri) ? proof : null;
}

/**
 * Only proof from the anonymous-public endpoint earns the stable disk key.
 * The key can be recomputed after a cold launch from the current authorized
 * identity and immutable asset ID; no profile, token, signed URL or proof is
 * persisted by this module. Until current public proof arrives the existing
 * authorized resolver remains unchanged, without the new stable key.
 */
export function usePublicOwnerMedia(args: OwnerMedia) {
  const key = publicOwnerMediaKey(args);
  const epoch = useSyncExternalStore(subscribeMediaSession,getMediaSessionEpoch,getMediaSessionEpoch);
  const [pulse,setPulse] = useState(0);
  const [result,setResult] = useState<{key:string;proof:PublicProof}|null>(null);
  const proof = result && result.key === key && result.proof.epoch === epoch && Date.now()-result.proof.checkedAt<freshMs && isUsableMediaUrl(result.proof.uri) ? result.proof : readProof(key,epoch);
  useEffect(()=>{
    const subscription=AppState.addEventListener('change', state=>{if(state==='active')setPulse(value=>value+1);});
    return ()=>subscription.remove();
  },[]);
  useEffect(()=>{
    if(!proof)return;
    const refreshAt=Math.min(proof.checkedAt+freshMs,(getMediaUrlExpiryMs(proof.uri)??Infinity)-MEDIA_URL_REFRESH_SKEW_MS);
    const timeout=setTimeout(()=>setPulse(value=>value+1),Math.max(1,refreshAt-Date.now()));
    return ()=>clearTimeout(timeout);
  },[proof]);
  useEffect(()=>{
    if (!key || !args.fileId) return;
    let cancelled=false;
    const cached=readProof(key,epoch);
    if(cached){setResult({key,proof:cached});return;}
    // Public-file resolution is intentionally separate from signed owner/staff alternatives.
    void brandApi.getPublicFileUrl(args.fileId,{forceRefresh:true}).then(uri=>{
      if(cancelled||epoch!==getMediaSessionEpoch())return;
      if(!uri||!isUsableMediaUrl(uri)||!/^https:\/\//i.test(uri)){
        proofCache.delete(key);setResult(null);return;
      }
      const next={uri,checkedAt:Date.now(),epoch};
      proofCache.set(key,next);
      while(proofCache.size>64)proofCache.delete(proofCache.keys().next().value!);
      setResult({key,proof:next});
    }).catch(()=>{
      // Network failure does not constitute proof; do not admit new disk reuse.
      if(!cancelled&&epoch===getMediaSessionEpoch()){proofCache.delete(key);setResult(null);}
    });
    return ()=>{cancelled=true;};
  },[key,epoch,args.fileId,pulse]);
  return {
    uri: proof?.uri ?? args.fallbackUri ?? null,
    cacheKey: proof && key ? key : null,
    renderKey: JSON.stringify([epoch,key,args.actorId??null,args.subjectId??null,args.fileId??null,args.slot,Boolean(proof)]),
  };
}
