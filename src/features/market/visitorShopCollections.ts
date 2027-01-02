import type { CollectionDto } from '@/src/api/BrandApi';

const asRecord = (value:unknown):Record<string,unknown> =>
  value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : {};
const str=(value:unknown)=>typeof value==='string'?value.trim():'';
const token=(value:unknown)=>str(value).toUpperCase();

export function isPublicVisitorStoreCollection(row:CollectionDto,ownerId:string) {
  return row.ownerId===ownerId && row.visibility==='PUBLIC' &&
    row.status==='PUBLISHED' && row.publicationStatus==='PUBLISHED' &&
    row.entityType==='COLLECTION' && row.isAvailableInStore;
}

export async function readVisitorShopCollections({
  ownerId,read,normalize,current,signal,
}:{
  ownerId:string;read:(cursor:string|null)=>Promise<unknown>;
  normalize:(row:unknown)=>CollectionDto|null;
  current:()=>boolean;signal?:AbortSignal;
}):Promise<CollectionDto[]> {
  if(!ownerId.trim())throw Error('Missing verified catalogue owner.');
  const seenCursors=new Set<string>(), accepted=new Map<string,CollectionDto>();
  let cursor:string|null=null;
  for(let page=0;page<10;page++){
    if(signal?.aborted||!current())throw Error('Catalogue scope changed.');
    const payload=asRecord(await read(cursor));
    if(signal?.aborted||!current())throw Error('Catalogue scope changed.');
    const source=asRecord(payload.data??payload);
    const rows=Array.isArray(source.items)?source.items:Array.isArray(source.data)?source.data:null;
    if(!rows) throw Error('Unable to read collections.');
    for(const raw of rows){
      const row=asRecord(raw);
      // Visibility must be explicit before normalization (legacy normalizer
      // defaults missing visibility to PUBLIC). Neither contradictory status
      // may be non-PUBLISHED. Scope and owner are independently checked.
      if(row.deletedAt!=null || token(row.visibility)!=='PUBLIC' ||
        token(row.publicationStatus??row.status)!=='PUBLISHED' ||
        (row.status!=null&&token(row.status)!=='PUBLISHED') ||
        (row.publicationStatus!=null&&token(row.publicationStatus)!=='PUBLISHED'))continue;
      // Legacy projection deliberately tolerates several older source shapes.
      // The public-only Store boundary cannot let an explicit contradiction
      // disappear into the normalizer's fallback or truthiness conversions.
      const owner=asRecord(row.owner);
      if ((row.ownerId!=null&&str(row.ownerId)!==ownerId) ||
        (owner.id!=null&&str(owner.id)!==ownerId) ||
        (row.entityType!=null&&token(row.entityType)!=='COLLECTION') ||
        (row.sourceType!=null&&!['COLLECTION','STORE_COLLECTION'].includes(token(row.sourceType))) ||
        (row.domain!=null&&token(row.domain)!=='STORE') ||
        // StoreCollection.type is the canonical audience, not entity type.
        (row.type!=null&&!['MALE','FEMALE','EVERYBODY'].includes(token(row.type))) ||
        (row.isAvailableInStore!=null&&row.isAvailableInStore!==true) ||
        (row.isAvailableInStore!==true&&token(row.domain)!=='STORE'))continue;
      const item=normalize(raw);
      if(item&&isPublicVisitorStoreCollection(item,ownerId)&&!accepted.has(item.id)) accepted.set(item.id,item);
    }
    const more=source.hasMore??source.hasNextPage;
    if(more!==true) {
      if(more!==false && str(source.nextCursor??source.endCursor)) throw Error('Missing collection paging state.');
      return [...accepted.values()];
    }
    const next=str(source.nextCursor??source.endCursor);
    if(!next||seenCursors.has(next))throw Error('Collection pagination did not advance.');
    seenCursors.add(next);cursor=next;
  }
  throw Error('Collection pagination exceeded the supported limit. Retry later.');
}
