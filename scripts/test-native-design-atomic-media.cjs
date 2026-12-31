const assert=require('node:assert/strict');
const path=require('node:path'),vm=require('node:vm');
const {compile,createScriptRequire}=require('./helpers/mobile-script-require');
const root=path.resolve(__dirname,'..');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const designId=id(201),session=id(401),base=[1,2,3,4,5,6].map(id);
const slots=['FRONT','BACK','LEFT_SIDE','RIGHT_SIDE','DETAIL','ON_MODEL'];
const asset=(n,viewSlot,existingMediaId)=>({id:'ui-'+n,uri:'file:///synthetic/'+n+'.png',fileName:n+'.png',mimeType:'image/png',fileSize:200,mediaKind:'image',viewSlot,...(existingMediaId?{existingMediaId}:{})});
const originals=base.map((mediaId,index)=>asset(index+1,slots[index],mediaId));
const replacement=[asset(99,'DETAIL'),originals[0],originals[1],originals[2],originals[3],originals[5]];
const initial={title:'Synthetic',visibility:'PUBLIC',type:'EVERYBODY',tags:['fixture'],designId,designStatus:'DRAFT',originalMediaIds:base,assets:replacement,coverMediaId:'ui-99',action:'draft',draftSessionToken:session,draftVersion:7,minPrice:120,maxPrice:240,originalPrices:{minPrice:120,maxPrice:240}};
let calls=[],mode='success',scope=1,env='sit-fixture',identity='actor:session:1:BRAND',sessionCalls=0,committedDetail=null;
const assertExactEmptyArray=value=>{assert(Array.isArray(value));assert.equal(value.length,0);assert.deepEqual(Reflect.ownKeys(value),['length']);};
const write=(route,body,config)=>{calls.push({route,body:JSON.parse(JSON.stringify(body??{})),config});assert.equal(config?._authScope,1);};
const instruction={fileId:id(99),expectedKey:'synthetic/new',uploadUrl:'https://fixture.invalid/upload',method:'PUT',viewSlot:'DETAIL'};
const fixtureDetail=()=>({id:mode==='wrong-open-id'?id(333):designId,designId:mode==='conflict-open-id'?id(333):designId,collectionId:designId,legacyCollectionId:designId,status:mode==='bad-open-status'?'UNKNOWN':mode==='empty-open-status'?'CHANGES_REQUESTED':mode==='array-open-status'?['DRAFT']:mode==='lower-open-status'?'draft':'DRAFT',...(mode==='conflict-open-status'?{publicationStatus:'PUBLISHED'}:{}),...(mode==='conflict-open-cover'?{coverMediaId:id(1),cover_media_id:id(2)}:{}),draftVersion:mode==='stale-before-init'||mode==='empty-stale-version'?8:mode==='string-open-version'?'7':7,minPrice:mode==='zero-original'||mode==='empty-original-zero'?0:120,maxPrice:240,...(mode.startsWith('empty')&&mode!=='empty-open-no-cover'?{coverMediaId:mode==='empty-open-cover'?id(1):null}:{}),medias:mode==='empty-open-no-medias'?undefined:mode.startsWith('empty')&&mode!=='empty-open-nonempty'?[]:base.map((mediaId,index)=>({id:mediaId,orderIndex:mode==='missing-open-order'&&index===1?undefined:index,viewSlot:mode==='legacy-null-open-slot'&&index===0?null:slots[index],...(mode==='conflict-open-file'&&index===0?{file:{id:id(701)},fileId:id(702)}:{}),...(mode==='conflict-open-slot'&&index===0?{view_slot:'BACK'}:{})}))});
const apiClient={
 post:async(route,body,config)=>{
  write(route,body,config);
  if(route.endsWith('/draft-session')){sessionCalls++;return {data:{data:{designId:mode==='wrong-session-design'?id(999):designId,sessionToken:mode==='stale-session'&&sessionCalls>1||mode==='empty-stale-session'?id(402):session,hasConflict:false}}};}
  if(route.endsWith('/media/initialize'))return {data:{data:{designId,uploads:mode==='incomplete'?[]:mode==='wrong-slot'?[{...instruction,viewSlot:'FRONT'}]:mode==='retry-success'?[{...instruction,fileId:id(100),expectedKey:'synthetic/retry',uploadUrl:'https://fixture.invalid/retry'}]:[instruction]}}};
  if(route==='/store/content-policy/acknowledge')return {data:{data:{}}};
  if(route==='/custom-order-configurations'){if(mode==='config-failure')throw Error('synthetic config failure');return {data:{data:{id:id(501)}}};}
  if(route.endsWith('/finalize')){
   if(mode==='finalize-failure'||mode==='config-then-finalize-failure')throw Error('synthetic rollback');
   if(mode==='stale-version')throw Error('Design media changed. Reopen the editor before retrying.');
   if(body.mediaManifest.mode==='EMPTY_DRAFT_METADATA_ONLY'){
    assert(body.mediaManifest&&typeof body.mediaManifest==='object'&&!Array.isArray(body.mediaManifest));
    assert.deepEqual(Reflect.ownKeys(body.mediaManifest).sort(),['baseMediaIds','items','mode']);
    assert.equal(body.mediaManifest.mode,'EMPTY_DRAFT_METADATA_ONLY');
    assertExactEmptyArray(body.mediaManifest.baseMediaIds);assertExactEmptyArray(body.mediaManifest.items);
    assertExactEmptyArray(body.completions);assert.equal(body.shouldPublish,false);assert.equal(body.action,'draft');
    assert(!Object.hasOwn(body,'coverMediaId')&&!Object.hasOwn(body,'coverIndex'));assert.equal(body.draftVersion,7);assert.equal(body.draftSessionToken,session);
    if(mode==='empty-finalize-failure')throw Error('synthetic rollback');
    if(mode==='empty-final-scope')env='other';
    const md=body.designMetadata,min=md.minPrice===undefined?fixtureDetail().minPrice:md.minPrice,max=md.maxPrice===undefined?fixtureDetail().maxPrice:md.maxPrice;
    return {data:{data:{...fixtureDetail(),status:mode==='empty-final-status'?'PUBLISHED':'DRAFT',draftVersion:mode==='empty-final-version'?9:8,minPrice:mode==='empty-final-price'?999:min,maxPrice:max,medias:mode==='empty-final-no-medias'?undefined:mode==='empty-final-invalid-medias'?{}:mode==='empty-final-nonempty'?[{id:id(1)}]:[],coverMediaId:mode==='empty-final-no-cover'?undefined:mode==='empty-final-cover'?id(1):null}}};
   }
   const medias=body.mediaManifest.items.map((x,index)=>({id:x.mediaId??id(900+index),fileId:x.uploadId??id(700+index),file:{id:x.uploadId??id(700+index)},orderIndex:index,viewSlot:x.viewSlot,view_slot:x.viewSlot}));
   if(mode==='bad-order'){medias[0].orderIndex=1;medias[1].orderIndex=0;}
   if(mode==='missing-order')delete medias[0].orderIndex;if(mode==='duplicate-order')medias[1].orderIndex=0;if(mode==='fractional-order')medias[0].orderIndex=0.5;if(mode==='out-of-range-order')medias[0].orderIndex=99;if(mode==='string-order')medias[0].orderIndex='0';
   if(mode==='conflict-final-file')medias[0].file={id:id(333)};
   if(mode==='array-final-file')medias[0].fileId=[medias[0].fileId];
   if(mode==='trim-final-file')medias[0].fileId=' '+medias[0].fileId;
   if(mode==='conflict-final-media')medias[0].mediaId=id(333);
   if(mode==='conflict-final-slot')medias[0].view_slot='FRONT';
   if(mode==='trim-final-slot')medias[0].viewSlot=' '+medias[0].viewSlot;
   if(mode==='null-final-slot'){medias[0].viewSlot=null;medias[0].view_slot=null;}
   if(mode==='duplicate-media')medias[1].id=medias[0].id;if(mode==='duplicate-file'){medias[1].fileId=medias[0].fileId;medias[1].file.id=medias[0].fileId;}if(mode==='bad-slot')medias[0].viewSlot='OTHER';
   const md=body.designMetadata,min=md.minPrice===undefined?fixtureDetail().minPrice:md.minPrice,max=md.maxPrice===undefined?fixtureDetail().maxPrice:md.maxPrice;
   committedDetail={...fixtureDetail(),status:mode==='bad-status'?'UNKNOWN':mode==='array-final-status'?['DRAFT']:mode==='lower-final-status'?'draft':body.action==='publish'?'IN_REVIEW':'DRAFT',
   ...(mode==='conflict-final-status'?{publicationStatus:'PUBLISHED'}:mode==='success'?{publicationStatus:body.action==='publish'?'IN_REVIEW':'DRAFT'}:{}),...(mode==='conflict-final-id'?{legacyCollectionId:id(333)}:{}),...(mode==='array-final-id'?{designId:[designId]}:{}),minPrice:mode==='bad-price'?999:min,maxPrice:max,draftVersion:mode==='bad-final-receipt'?9:mode==='string-final-version'?'8':mode==='missing-final-version'?undefined:8,medias,coverMediaId:medias[mode==='bad-cover'?1:body.coverIndex].id,...(mode==='conflict-final-cover'?{cover_media_id:id(333)}:{}),...(mode==='trim-final-cover'?{coverMediaId:' '+medias[body.coverIndex].id}:{})};
   if(mode.startsWith('retained-')){if(mode==='retained-stale-after-finalize')env='other';return {data:{data:{...committedDetail,medias:[],...(mode==='retained-bad-header'?{coverMediaId:id(999)}:{})}}};}
   return {data:{data:committedDetail}};
  }
  throw Error('Unexpected POST '+route);
 },
 get:async(route,config)=>{write('GET '+route,{},config);if(route.endsWith('/custom-order-configuration'))return {data:{data:null}};if(committedDetail&&mode.startsWith('retained-')){if(mode==='retained-detail-error')throw Error('fresh detail unavailable');return {data:{data:mode==='retained-detail-changed'?{...committedDetail,draftVersion:9}:committedDetail}};}return {data:{data:fixtureDetail()}};},
 patch:async()=>{throw Error('legacy PATCH is forbidden')},delete:async()=>{throw Error('legacy DELETE is forbidden')},
};
const entry=path.join(root,'src/api/DesignApi.ts'),m={exports:{}};
const mocks={
 '@/src/api/httpClient':{apiClient,getApiSessionScope:()=>scope,getApiEnvironmentKey:()=>env,getApiSecurityIdentity:()=>identity},
 './CategorySuggestionsApi':{normalizeCategoryProposal:()=>null},
 '../utils/uploadFinalizeRetry':{retryUploadCompletion:fn=>fn()},
 'react-native':{Platform:{OS:'android'}},
 'expo-file-system':{File:class {constructor(uri){this.uri=uri;}}},
 'expo/fetch':{fetch:async(url)=>{calls.push({route:'UPLOAD',url});if(mode==='env-switch')env='other';if(mode==='same-actor-session-switch')identity='actor:new-session:2:BRAND';return {ok:mode!=='upload-failure',status:mode==='upload-failure'?500:200};}},
 '@/src/api/LegalApi':{getRequiredLegalAcceptances:async()=>[],LEGAL_CONTENT_PUBLISH_DOCUMENT_KEYS:[]},
 '@/src/utils/uploadValidation':{MOBILE_UPLOAD_POLICIES:{designMedia:{}},assertValidPickedUploadAssets:()=>undefined},
 '@/src/utils/imageCompression':{compressPickedImage:async(uri,width,height,fileName,_purpose,meta)=>({uri,width,height,fileName,mimeType:meta.mimeType,fileSize:meta.fileSize})},
 '@/src/features/design-editor/designEditorMediaPreparation':{designMediaPreparationKey:()=>''},
};
const req=createScriptRequire({repoRoot:root,mocks});
vm.runInNewContext(compile(entry),{module:m,exports:m.exports,require:name=>req(name,entry),console,Date,Math,setTimeout,clearTimeout,URL,URLSearchParams},{filename:entry});
const api=m.exports;
const reset=next=>{mode=next;calls=[];sessionCalls=0;committedDetail=null;scope=1;env='sit-fixture';identity='actor:session:1:BRAND';};
const routes=()=>calls.map(x=>x.route==='UPLOAD'||x.route.startsWith('GET')?x.route:x.route.split('/').at(-1));
async function run(){
 const opened={id:designId,actorId:'actor',scope:1,environment:'sit',securityIdentity:'actor:session:1:BRAND',version:7,sessionToken:session,baseMediaIds:base,originalPrices:{minPrice:120,maxPrice:240}};
 assert.equal(api.isNativeOpenedDesignAuthorityCurrent(opened,opened),true);
 for(const changed of [{actorId:'other'},{scope:2},{environment:'other'},{securityIdentity:'actor:new:2:BRAND'},{version:8},{sessionToken:id(402)},{baseMediaIds:[...base].reverse()}])assert.equal(api.isNativeOpenedDesignAuthorityCurrent(opened,{...opened,...changed}),false);
 assert.equal(api.designRecoveryMode(designId,'task'),'REOPEN_CURRENT');assert.equal(api.designRecoveryMode(null,'task'),'LOCAL_NEW_DRAFT');
 reset('success');
 await api.saveDesignEditor(initial);
 assert.deepEqual(routes(),['GET /designs/'+designId,'draft-session','initialize','UPLOAD','draft-session','finalize']);
 const init=calls[2].body,final=calls.at(-1).body;
 assert.deepEqual(init.manifestEdit,{baseMediaIds:base,retainedMediaIds:[base[0],base[1],base[2],base[3],base[5]],draftVersion:7,draftSessionToken:session});
 assert.deepEqual(final.mediaManifest,{baseMediaIds:base,items:[{uploadId:id(99),viewSlot:'DETAIL'},...replacement.slice(1).map(x=>({mediaId:x.existingMediaId,viewSlot:x.viewSlot}))]});
 assert.equal(final.coverIndex,0);assert.equal(final.draftVersion,7);assert.equal(final.draftSessionToken,session);assert.equal(final.designMetadata.minPrice,120);assert.equal(final.designMetadata.maxPrice,240);assert.equal(final.completions[0].fileId,id(99));assert.equal(final.coverMediaId,undefined);
 for(const call of calls.filter(x=>x.route.endsWith('/draft-session'))){assert.equal(call.body.manifestEdit,true);assert.equal(call.body.forceNew,false);assert.equal(call.body.existingToken,session);}
 for(const bad of ['incomplete','wrong-slot','upload-failure','stale-session','wrong-session-design','finalize-failure','stale-version']){
  reset(bad);await assert.rejects(api.saveDesignEditor(initial));
  if(bad!=='finalize-failure'&&bad!=='stale-version')assert(!routes().includes('finalize'),bad);
  if(bad==='incomplete'||bad==='wrong-slot')assert(!routes().includes('UPLOAD'));
 }
 reset('upload-failure');await assert.rejects(api.saveDesignEditor(initial),/Upload failed/);assert(!routes().includes('finalize'));
 reset('retry-success');await api.saveDesignEditor(initial);
 assert.equal(calls.at(-1).body.mediaManifest.items[0].uploadId,id(100));assert.equal(calls.at(-1).body.completions[0].fileId,id(100));assert.equal(calls.at(-1).body.completions[0].s3Key,'synthetic/retry');
 assert.equal(calls.at(-1).body.draftVersion,7);assert.equal(calls.at(-1).body.draftSessionToken,session);
 reset('legacy-null-open-slot');const legacyRepaired=await api.saveDesignEditor(initial);assert.equal(legacyRepaired.detail.medias[1].receiptViewSlot,'FRONT');assert.equal(calls.at(-1).body.mediaManifest.items[1].viewSlot,'FRONT');
 reset('success');const retained=[originals[5],...originals.slice(0,5)];
 await api.saveDesignEditor({...initial,assets:retained,coverMediaId:originals[2].id});
 assert.deepEqual(routes(),['GET /designs/'+designId,'draft-session','draft-session','finalize']);
 assert.equal(calls.at(-1).body.coverIndex,3);assert.equal(calls.at(-1).body.mediaManifest.items[0].mediaId,base[5]);assert.deepEqual(calls.at(-1).body.completions,[]);
 reset('retained-sparse');const sparse=await api.saveDesignEditor({...initial,assets:retained,coverMediaId:originals[2].id});
 assert.deepEqual(routes(),['GET /designs/'+designId,'draft-session','draft-session','finalize','GET /designs/'+designId]);assert.equal(sparse.detail.medias[0].id,base[5]);assert.equal(sparse.detail.coverMediaId,base[2]);assert.equal(calls.at(-1).config.headers['Cache-Control'],'no-store');
 for(const failure of ['retained-detail-error','retained-detail-changed','retained-bad-header','retained-stale-after-finalize']){reset(failure);await assert.rejects(api.saveDesignEditor({...initial,assets:retained,coverMediaId:originals[2].id}),/response could not be verified/);assert.equal(routes().filter(x=>x==='finalize').length,1);if(failure==='retained-bad-header'||failure==='retained-stale-after-finalize')assert.equal(routes().filter(x=>x.startsWith('GET')).length,1);else assert.equal(routes().filter(x=>x.startsWith('GET')).length,2);}
 for(const invalid of [{draftVersion:undefined},{draftSessionToken:undefined},{designStatus:'PUBLISHED'},{originalMediaIds:undefined},{assets:[]},{coverMediaId:'not-found'},{assets:[...replacement,asset(100,'OTHER')]},{assets:[replacement[0],asset(100,'DETAIL')]}]){
  reset('success');await assert.rejects(api.saveDesignEditor({...initial,...invalid}));assert.equal(calls.length,0,'invalid plan before any media/session calls');
 }
 // Multi-file partial plan is rejected before the first real uploader stub.
 reset('success');const twoNew=[asset(99,'DETAIL'),asset(100,'ON_MODEL'),...originals.slice(0,4)];
 await assert.rejects(api.saveDesignEditor({...initial,assets:twoNew}),/Incomplete upload instructions/);assert(!routes().includes('UPLOAD'));assert(!routes().includes('finalize'));
 for(const invalidOpen of ['stale-before-init','wrong-open-id','bad-open-status','string-open-version','missing-open-order','conflict-open-id','array-open-status','lower-open-status','conflict-open-status','conflict-open-cover','conflict-open-file','conflict-open-slot']){reset(invalidOpen);await assert.rejects(api.saveDesignEditor(initial),/Design media changed/);assert.deepEqual(routes(),['GET /designs/'+designId]);}
 for(const drift of ['env-switch','same-actor-session-switch']){reset(drift);await assert.rejects(api.saveDesignEditor(initial),/sign-in changed/);assert(!routes().includes('finalize'));}
 assert.equal(api.nativeManifestPriceInput('',120),null);assert.equal(api.nativeManifestPriceInput('',0),null);assert.equal(api.nativeManifestPriceInput('0',0),undefined);assert.equal(api.nativeManifestPriceInput('0',120),0);assert.equal(api.nativeManifestPriceInput('120',120),undefined);
 reset('zero-original');let unchangedZero=await api.saveDesignEditor({...initial,originalPrices:{minPrice:0,maxPrice:240},minPrice:api.nativeManifestPriceInput('0',0),maxPrice:undefined});assert.equal(unchangedZero.detail.minPrice,0);assert.equal(calls.at(-1).body.designMetadata.minPrice,undefined);
 reset('zero-original');let clearedZero=await api.saveDesignEditor({...initial,originalPrices:{minPrice:0,maxPrice:240},minPrice:api.nativeManifestPriceInput('',0),maxPrice:undefined});assert.equal(clearedZero.detail.minPrice,null);assert.equal(calls.at(-1).body.designMetadata.minPrice,null);
 reset('success');let changed=await api.saveDesignEditor({...initial,minPrice:121,maxPrice:undefined});assert.equal(changed.detail.minPrice,121);assert.equal(changed.detail.maxPrice,240);assert.equal(calls.at(-1).body.designMetadata.minPrice,121);assert.equal(calls.at(-1).body.designMetadata.maxPrice,undefined);
 reset('success');let cleared=await api.saveDesignEditor({...initial,minPrice:null,maxPrice:0});assert.equal(cleared.detail.minPrice,null);assert.equal(cleared.detail.maxPrice,0);assert.equal(calls.at(-1).body.designMetadata.minPrice,null);assert.equal(calls.at(-1).body.designMetadata.maxPrice,0);
 reset('success');await assert.rejects(api.saveDesignEditor({...initial,minPrice:241,maxPrice:undefined}),/price range/);assert.equal(calls.length,0);
 reset('success');await assert.rejects(api.saveDesignEditor({...initial,minPrice:121,originalPrices:{minPrice:121,maxPrice:240}}),/Design media changed/);assert.deepEqual(routes(),['GET /designs/'+designId]);
 for(const mismatch of ['bad-final-receipt','string-final-version','missing-final-version','bad-order','missing-order','duplicate-order','fractional-order','out-of-range-order','string-order','bad-cover','duplicate-media','duplicate-file','bad-status','bad-slot','bad-price','array-final-status','lower-final-status','conflict-final-status','conflict-final-id','array-final-id','conflict-final-cover','trim-final-cover','conflict-final-file','array-final-file','trim-final-file','conflict-final-media','conflict-final-slot','trim-final-slot','null-final-slot']){reset(mismatch);await assert.rejects(api.saveDesignEditor(initial),/response could not be verified/);assert.equal(routes().filter(x=>x==='finalize').length,1);}
 const publish={...initial,action:'publish',customOrderConfiguration:{title:'Synthetic config',requiredMeasurementKeys:[],requiredFreeformPointIds:[],baseProductionCharge:'1',fabricCostPerYard:'1',productionLeadDays:1,deliveryMinDays:1,deliveryMaxDays:2,deliveryScope:'test',revisionPolicy:'test',returnPolicy:'test',defectPolicy:'test',fabricSourcingMode:'BRAND_SOURCED',rules:[]}};
 reset('config-failure');await assert.rejects(api.saveDesignEditor(publish),/config failure/);
 assert(routes().includes('UPLOAD'));assert(!routes().includes('finalize'));assert(calls.findIndex(x=>x.route==='UPLOAD')<calls.findIndex(x=>x.route==='/custom-order-configurations'));
 reset('config-then-finalize-failure');await assert.rejects(api.saveDesignEditor(publish),/synthetic rollback/);
 assert(calls.findIndex(x=>x.route==='/custom-order-configurations')<calls.findIndex(x=>x.route.endsWith('/finalize')),'separate config persisted before failed media finalize');
 reset('success');const published=await api.saveDesignEditor(publish);assert.equal(published.detail.receiptStatus,'IN_REVIEW');
 const zeroDraft={...initial,originalMediaIds:[],assets:[],coverMediaId:undefined};
 reset('empty');const emptySaved=await api.saveDesignEditor(zeroDraft);
 assert.deepEqual(routes(),['GET /designs/'+designId,'draft-session','finalize']);
 assert.equal(emptySaved.detail.receiptStatus,'DRAFT');assert.equal(emptySaved.detail.receiptVersion,8);assert.equal(emptySaved.detail.receiptCoverMediaId,null);assertExactEmptyArray(emptySaved.detail.medias);
 reset('empty-original-zero');const zeroCleared=await api.saveDesignEditor({...zeroDraft,originalPrices:{minPrice:0,maxPrice:240},minPrice:null,maxPrice:undefined});assert.equal(zeroCleared.detail.minPrice,null);assert.equal(zeroCleared.detail.maxPrice,240);
 for(const invalid of [{action:'publish'},{designStatus:'CHANGES_REQUESTED'},{designStatus:'REJECTED'},{originalMediaIds:base},{coverMediaId:'stale-cover'},{coverMediaId:null}]){
   reset('empty');await assert.rejects(api.saveDesignEditor({...zeroDraft,...invalid}),/at least one design media/);assert.equal(calls.length,0);
 }
 for(const bad of ['empty-open-no-cover','empty-open-cover','empty-open-no-medias','empty-open-nonempty','empty-open-status','empty-stale-version']){
   reset(bad);await assert.rejects(api.saveDesignEditor(zeroDraft),/Design media changed/);assert.deepEqual(routes(),['GET /designs/'+designId]);
 }
 reset('empty-stale-session');await assert.rejects(api.saveDesignEditor(zeroDraft),/Design media changed/);assert.deepEqual(routes(),['GET /designs/'+designId,'draft-session']);
 for(const bad of ['empty-final-no-cover','empty-final-cover','empty-final-no-medias','empty-final-invalid-medias','empty-final-nonempty','empty-final-status','empty-final-version','empty-final-price','empty-final-scope']){
   reset(bad);await assert.rejects(api.saveDesignEditor(zeroDraft),/response could not be verified/);assert.deepEqual(routes(),['GET /designs/'+designId,'draft-session','finalize']);
 }
 reset('empty-finalize-failure');await assert.rejects(api.saveDesignEditor(zeroDraft),/synthetic rollback/);assert.deepEqual(routes(),['GET /designs/'+designId,'draft-session','finalize']);

 reset('stale-version');await assert.rejects(api.saveDesignEditor(initial),/Design media changed/);
 assert.equal(calls.at(-1).body.draftVersion,7);assert.equal(calls.at(-1).body.draftSessionToken,session);
 console.log('Native actual DesignApi B420+B421 synthetic sparse retained receipt, raw order/version, explicit price null/zero/omitted, scoped retry and B422 zero-media metadata-only strict authority passed');
}
async function mountedBootstrap(){
 const React=require('react'),Renderer=require('react-test-renderer');
 const hentry=path.join(root,'src/features/design-editor/useDesignManifestBootstrapFence.ts'),hm={exports:{}};
 const hrequire=createScriptRequire({repoRoot:root,mocks:{react:React}});
 vm.runInNewContext(compile(hentry),{module:hm,exports:hm.exports,require:name=>hrequire(name,hentry),console,Date,Math},{filename:hentry});
 const {useDesignManifestBootstrapFence}=hm.exports;
 let begin,current={scope:1,environment:'sit',securityIdentity:'actor:session:1:BRAND'};
 function Host({design=designId,actor='actor'}){begin=useDesignManifestBootstrapFence(design,actor);return null;}
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let tree;await Renderer.act(async()=>{tree=Renderer.create(React.createElement(Host,{}));});
 const first=begin({...current},()=>current);assert(first());
 const second=begin({...current},()=>current);assert(!first(),'new bootstrap invalidates same actor/design older receipt');assert(second());
 current={...current,environment:'other'};assert(!second(),'same actor environment drift denied');
 current={scope:1,environment:'sit',securityIdentity:'actor:session:1:BRAND'};
 const third=begin({...current},()=>current);
 current={...current,securityIdentity:'actor:new:2:BRAND'};assert(!third(),'same person new session denied');
 current={scope:1,environment:'sit',securityIdentity:'actor:session:1:BRAND'};
 const beforeRoute=begin({...current},()=>current);await Renderer.act(async()=>tree.update(React.createElement(Host,{design:id(333)})));assert(!beforeRoute(),'different current design cannot borrow old bootstrap receipt');
 const beforeActor=begin({...current},()=>current);await Renderer.act(async()=>tree.update(React.createElement(Host,{design:id(333),actor:'other'})));assert(!beforeActor(),'different actor denied');
 const beforeUnmount=begin({...current},()=>current);assert(beforeUnmount());await Renderer.act(async()=>tree.unmount());assert(!beforeUnmount(),'unmounted receipt denied');
 assert.equal(api.designRecoveryMode(designId,'old-task'),'REOPEN_CURRENT');assert.equal(api.designRecoveryMode(null,'old-task'),'LOCAL_NEW_DRAFT');
 assert(api.matchesNativeManifestSession({designId,collectionId:designId,legacyCollectionId:designId,sessionToken:session,hasConflict:false},designId,session));
 assert(!api.matchesNativeManifestSession({designId:id(333),sessionToken:session,hasConflict:false},designId,session));
 assert(!api.matchesNativeManifestSession({designId,sessionToken:id(402),hasConflict:false},designId,session));
 console.log('Actual mounted provider bootstrap fence: generation, exact actor/environment/design/session receipt and recovery mode');
}
run().then(mountedBootstrap).catch(err=>{console.error(err);process.exitCode=1;});
