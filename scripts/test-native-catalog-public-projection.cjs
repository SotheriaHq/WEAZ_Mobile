const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createScriptRequire } = require('./helpers/mobile-script-require');
const root = path.resolve(__dirname, '..');
const parent = path.join(root, 'scripts/test-native-catalog-public-projection.cjs');
const calls = [], cache = new Map();
let visitorPageProof=false;
const key = value => JSON.stringify(value);
const fixture = (id, domain, status = 'PUBLISHED') => ({id, domain, title:id, ownerId:'fixture-brand', status, publicationStatus:status, visibility:'PUBLIC'});
const apiClient = { get: async (route, config) => {
  const url = new URL(route,'https://fixture.invalid');
  const store = url.pathname.startsWith('/store-collections');
  const publicView = url.searchParams.get('view') === 'public' || config?.params?.view === 'public';
  calls.push({pathname:url.pathname, publicView, config,cursor:url.searchParams.get('cursor'),visibility:url.searchParams.get('visibility')});
  if(visitorPageProof){assert.equal(store,true);assert.equal(publicView,true);assert.equal(url.pathname,'/store-collections/user/fixture-brand');const cursor=url.searchParams.get('cursor');const items=cursor?[{...fixture('second','STORE'),type:'MALE'},{...fixture('third','STORE'),type:'FEMALE'},fixture('store-public','STORE')]:[{...fixture('store-public','STORE'),type:'EVERYBODY'},fixture('draft','STORE','DRAFT'),{...fixture('foreign','STORE'),ownerId:'other'},{...fixture('private','STORE'),visibility:'PRIVATE'},{...fixture('deleted','STORE'),deletedAt:'2026-01-01'},{...fixture('missing','STORE'),visibility:undefined},{...fixture('editorial','DESIGN'),entityType:'COLLECTION',isAvailableInStore:true},{...fixture('false','STORE'),isAvailableInStore:false},{...fixture('truthy-malformed','STORE'),isAvailableInStore:'false'},{...fixture('conflicting-owner','STORE'),owner:{id:'foreign'}},{...fixture('conflicting-entity','STORE'),entityType:'DESIGN'}];return {data:{data:{items,hasNextPage:!cursor,endCursor:cursor?null:'next'}}};}
  if(url.pathname.includes('/user/')){
    const items = store
      ? [fixture('store-public','STORE'), ...(!publicView ? [fixture('store-owner-only','STORE','DRAFT')] : [])]
      : [fixture('design-public','DESIGN')];
    return {data:{data:{items,total:items.length,hasMore:false}}};
  }
  return {data:{data:fixture(store && !publicView ? 'owner-detail' : 'public-detail',store?'STORE':'DESIGN')}};
}};
const client = {
  setQueryData: (k,v) => cache.set(key(k),v),
  getQueryData: k => cache.get(key(k)),
};
const mocks = {
  './httpClient': {apiClient,getApiEnvironmentKey:()=> 'fixture'},
  '@/src/api/httpClient': {apiClient,getApiEnvironmentKey:()=> 'fixture'},
  '@/src/api/coalesceRequest': {invalidateCoalesced:()=>{}},
  '@/src/utils/mediaUrlPolicy': {getMediaUrlIdentity:()=>null,isRenewableMediaUrl:()=>false,isUsableMediaUrl:()=>false,mediaUrlCacheExpiresAt:()=>null},
  '@/src/utils/mediaUrlSession': {getMediaSessionEpoch:()=>0,advanceMediaSessionEpoch:()=>{}},
  '@/src/utils/uploadValidation': {MOBILE_UPLOAD_POLICIES:{},assertValidPickedUploadAsset:()=>{}},
  '@/src/api/DesignApi': {getDesignDetail:()=>{throw Error('unrelated design detail');}},
  '@/src/query/queryClient': {WIEZ_MEDIA_URL_GC_TIME_MS:1000,WIEZ_QUERY_STALE_TIME_MS:1000},
  '@tanstack/react-query': {useQuery:opts=>opts,useQueryClient:()=>client},
};
const load = createScriptRequire({repoRoot:root,mocks,globals:{URLSearchParams}});
const { brandApi } = load('@/src/api/BrandApi',parent);
const { queryKeys, isPersistableWiezQueryKey } = load('@/src/query/queryKeys',parent);
const queries = load('@/src/query/catalogQueries',parent);
const ids = items => Array.from(items,item=>item.id);
function verifyPair(expectedPublic){
  assert.equal(calls.length,2);
  assert.equal(calls.find(x=>x.pathname==='/designs/user/fixture-brand').publicView,false);
  assert.equal(calls.find(x=>x.pathname==='/store-collections/user/fixture-brand').publicView,expectedPublic);
}
(async()=>{
  const base={ownerId:'fixture-brand',scope:'all',limit:80};
  const privateQuery=queries.useBrandCollectionsQuery(base);
  const visitorQuery=queries.useBrandCollectionsQuery({...base,publicView:true});
  assert.notEqual(key(privateQuery.queryKey),key(visitorQuery.queryKey));
  assert.equal(key(queryKeys.brand.collections(base.ownerId,{scope:'design'})),key(queryKeys.brand.collections(base.ownerId,{scope:'design',publicView:true})));
  assert.notEqual(key(queryKeys.brand.collections(base.ownerId,{scope:'store'})),key(queryKeys.brand.collections(base.ownerId,{scope:'store',publicView:true})));
  const owner=await privateQuery.queryFn();verifyPair(false);
  assert(ids(owner).includes('store-owner-only'));
  client.setQueryData(privateQuery.queryKey,owner);
  assert.equal(client.getQueryData(visitorQuery.queryKey),undefined,'owner cache cannot seed visitor identity');
  calls.length=0;
  const visitor=await visitorQuery.queryFn();verifyPair(true);
  assert.deepEqual(ids(visitor).sort(),['design-public','store-public']);
  calls.length=0;
  const refreshed=await queries.refreshBrandCollectionsQuery(client,{...base,publicView:true});verifyPair(true);
  assert.deepEqual(ids(refreshed).sort(),['design-public','store-public']);
  assert.deepEqual(ids(client.getQueryData(visitorQuery.queryKey)).sort(),['design-public','store-public']);
  assert(ids(client.getQueryData(privateQuery.queryKey)).includes('store-owner-only'),'visitor refresh must not overwrite owner cache');
  calls.length=0;await queries.refreshBrandCollectionsQuery(client,base);verifyPair(false);
  assert(!ids(client.getQueryData(visitorQuery.queryKey)).includes('store-owner-only'));
  calls.length=0;
  await brandApi.getOwnerCatalogue('fixture-brand');verifyPair(false);
  calls.length=0;
  const ownerDetail=queries.useCollectionDetailQuery('fixture','store');
  const publicDetail=queries.useCollectionDetailQuery('fixture','store',{publicView:true});
  assert.notEqual(key(ownerDetail.queryKey),key(publicDetail.queryKey));
  assert.equal(key(queryKeys.brand.collectionDetail('fixture','design')),key(queryKeys.brand.collectionDetail('fixture','design',true)));
  client.setQueryData(ownerDetail.queryKey,await ownerDetail.queryFn());
  assert.equal(calls[0].publicView,false);
  assert.equal(client.getQueryData(publicDetail.queryKey),undefined);
  calls.length=0;
  const detail=await publicDetail.queryFn();
  assert.equal(detail.id,'public-detail');assert.equal(calls[0].publicView,true);
  calls.length=0;
  await queries.refreshCollectionDetailQuery(client,'fixture','store',true);
  assert.equal(calls[0].publicView,true);
  assert.equal(typeof calls[0].config.params._cb,'number');
  assert.equal(client.getQueryData(publicDetail.queryKey).id,'public-detail');
  assert.equal(client.getQueryData(ownerDetail.queryKey).id,'owner-detail');
  calls.length=0;
  await queries.useCollectionDetailQuery('fixture','design',{publicView:true}).queryFn();
  assert.equal(calls[0].publicView,false);
  calls.length=0;visitorPageProof=true;
  const controller=new AbortController();
  const storeShop=await brandApi.getVisitorShopCollections('fixture-brand',controller.signal);
  assert.deepEqual(ids(storeShop),['store-public','second','third']);
  assert.deepEqual(calls.map(x=>x.cursor),[null,'next']);
  assert(calls.every(x=>x.publicView&&x.visibility==='public'&&x.config.signal===controller.signal));
  assert.equal(isPersistableWiezQueryKey(['brand','visitorShopStoreCollections','fixture-brand','scope']),false);
  visitorPageProof=false;
  // Actual catalog entry and pull-to-refresh keep visitor projection aligned;
  // owner full catalogue path and collection commerce actor eligibility stay separate.
  const catalog=fs.readFileSync(path.join(root,'app/(tabs)/catalog/index.tsx'),'utf8');
  assert.match(catalog,/const visitorCollectionsQuery = useBrandCollectionsQuery\(\s*\{\s*ownerId: collectionOwnerId,\s*scope: 'all',\s*publicView: true,/);
  assert.match(catalog,/await refreshBrandCollectionsQuery\(queryClient, \{\s*ownerId: collectionOwnerId,\s*scope: 'all',\s*publicView: !isOwner,/);
  console.log('Native catalog public Store projection: exact list and refresh transport, isolated owner and public cache, explicit public Store detail, unchanged Design and owner requests passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
