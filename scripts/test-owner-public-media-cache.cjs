const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const React=require('react');
const {act,create}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.join(__dirname,'..');
const src=fs.readFileSync(path.join(root,'src/hooks/usePublicOwnerMedia.ts'),'utf8');
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
let epoch=0, calls=0, environment='test-env', now=Date.now(), appStateListener, response='https://example.invalid/public/a?sig=one';
const listeners=new Set();
const modules={
 react:React,
 'react-native':{AppState:{addEventListener:(_,fn)=>{appStateListener=fn;return {remove(){appStateListener=undefined;}};}}},
 '@/src/api/BrandApi':{brandApi:{getPublicFileUrl:async()=>{calls++;return await response;}}},
 '@/src/api/httpClient':{getApiEnvironmentKey:()=>environment,apiClient:{post:async(path,body)=>{assert.equal(path,'/uploads/public-urls');calls++;const url=await response;return {data:{items:body.fileIds.map(fileId=>({fileId,url}))}};}}},
 '@/src/utils/mediaUrlSession':{getMediaSessionEpoch:()=>epoch,subscribeMediaSession:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}},
 '@/src/utils/mediaUrlPolicy':{getMediaUrlExpiryMs:()=>null,getMediaUrlIdentity:uri=>uri.split('?')[0],isRenewableMediaUrl:uri=>Boolean(uri?.includes('?sig=')),isUsableMediaUrl:uri=>typeof uri==='string'&&uri.startsWith('https:')},
};
function load(){const m={exports:{}};vm.runInNewContext(js,{module:m,exports:m.exports,Date:{now:()=>now},setTimeout,clearTimeout,require:n=>modules[n]??require(n)});return m.exports;}
const ids={actorId:'11111111-1111-4111-8111-111111111111',subjectId:'22222222-2222-4222-8222-222222222222',fileId:'33333333-3333-4333-8333-333333333333',slot:'avatar',fallbackUri:'https://private.example.invalid/temporary'};
const other={...ids,actorId:'44444444-4444-4444-8444-444444444444'};
const settle=()=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,35));});
async function run(){
 let api=load(),last,view;
 const Harness=props=>{last=api.usePublicOwnerMedia(props);return null;};
 await act(async()=>{view=create(React.createElement(Harness,ids));}); await settle();
 const key=last.cacheKey;assert.ok(key);assert.equal(last.uri,response);assert.equal(calls,1);
 // Synthetic native disk cache keyed like ExpoImage rather than raw signed URL.
 const disk=new Map([[key,'decoded public asset bytes']]);
 await act(async()=>view.unmount());
 await act(async()=>{view=create(React.createElement(Harness,ids));}); await settle();
 assert.equal(calls,1,'warm route re-entry uses current public proof');assert.equal(last.cacheKey,key);
 await act(async()=>view.unmount());
 api=load();response='https://example.invalid/public/a?sig=rotated';
 await act(async()=>{view=create(React.createElement(Harness,ids));}); await settle();
 assert.equal(calls,2,'cold launch requires current public proof');assert.equal(last.cacheKey,key);assert.equal(disk.get(last.cacheKey),'decoded public asset bytes');
 now+=4*60_000+1;response=null;
 await act(async()=>appStateListener('active')); await settle();
 assert.equal(last.cacheKey,null,'expired mounted proof denied on resume');
 await act(async()=>view.unmount());
 response=null;api=load();
 await act(async()=>{view=create(React.createElement(Harness,ids));}); await settle();
 assert.equal(last.cacheKey,null,'public denial cannot reuse disk key');assert.equal(last.uri,ids.fallbackUri);
 await act(async()=>view.unmount());
 api=load();let resolve;response=new Promise(r=>{resolve=r;});
 await act(async()=>{view=create(React.createElement(Harness,ids));}); await settle();
 assert.equal(last.cacheKey,null);
 response=null;
 await act(async()=>{epoch++;for(const fn of listeners)fn();view.update(React.createElement(Harness,other));});
 await act(async()=>resolve('https://example.invalid/public/late'));
 assert.equal(last.cacheKey,null,'late prior account proof ignored');
 assert.notEqual(api.publicOwnerMediaKey(other),key);
 assert.notEqual(api.publicOwnerMediaKey({...ids,slot:'banner'}),key);
 assert.notEqual(api.publicOwnerMediaKey({...ids,fileId:'55555555-5555-4555-8555-555555555555'}),key);
 assert.notEqual(api.publicOwnerMediaKey({...ids,revision:'updated'}),api.publicOwnerMediaKey(ids));
 assert.notEqual(api.publicOwnerMediaKey({...ids,workspaceId:other.actorId}),api.publicOwnerMediaKey(ids));
 const prior=api.publicOwnerMediaKey(ids); environment='other-env'; assert.notEqual(api.publicOwnerMediaKey(ids),prior);
 assert.equal(api.publicOwnerMediaKey({...ids,enabled:false}),null);
 assert.equal(api.publicOwnerMediaKey({...ids,fileId:'https://example.invalid/'}),null);
 await act(async()=>view.unmount());
 response=null;api=load();
 await act(async()=>{view=create(React.createElement(Harness,{...ids,actorId:'guest',authorizedOwnerFallback:false}));}); await settle();
 assert.equal(last.uri,null,'denied visitor cannot paint a signed fallback');assert.equal(last.cacheKey,null);
 await act(async()=>view.unmount());
 response='https://example.invalid/public/a?sig=fresh';api=load();const startCalls=calls;
 await act(async()=>{view=create(React.createElement(React.Fragment,null,React.createElement(Harness,ids),React.createElement(Harness,{...ids,fileId:other.actorId,slot:'banner'})));}); await settle();
 assert.equal(calls,startCalls+1,'visible public media wave uses one batch');
 await act(async()=>view.unmount());
 console.log('Mounted owner public media: warm route, cold process and rotated key, denial, late account switch and asset change passed');
}
run().catch(err=>{console.error(err);process.exitCode=1;});
const component=fs.readFileSync(path.join(root,'components/ui/PublicOwnerMediaImage.tsx'),'utf8');
assert.match(component,/cachePolicy=\{media.cacheKey\?'memory-disk':'memory'\}/);
assert.match(component,/source=\{media.cacheKey\?\{uri:media.uri,cacheKey:media.cacheKey\}:\{uri:media.uri\}\}/);
assert.doesNotMatch(component,/<StableImage[^>]*cacheKey=/);
