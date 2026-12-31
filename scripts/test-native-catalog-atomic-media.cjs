const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {compile,createScriptRequire}=require('./helpers/mobile-script-require');
const repoRoot=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(repoRoot,rel),'utf8');
function load(relative,mocks={}) {
 const entry=path.join(repoRoot,relative),m={exports:{}};
 const scriptRequire=createScriptRequire({repoRoot,mocks});
 vm.runInNewContext(compile(entry),{module:m,exports:m.exports,require:id=>scriptRequire(id,entry),console,Date,Math,setTimeout,clearTimeout,URL,URLSearchParams},{filename:entry});
 return m.exports;
}
const calls=[];
let mode='success';
const instruction={fileId:'upload-new',expectedKey:'fixture/new',uploadUrl:'https://fixture.invalid/upload',method:'PUT'};
const apiClient={
 post:async (route,body)=>{calls.push({route,body});
  if(route.endsWith('/media/initialize'))return {data:{data:{uploads:mode==='incomplete'?[]:[instruction]}}};
  if(route.endsWith('/finalize'))return {data:{data:{id:'design-fixture',status:'DRAFT',medias:[{id:'media-new',viewSlot:'FRONT'},{id:'back',viewSlot:'BACK'},{id:'left',viewSlot:'LEFT_SIDE'},{id:'right',viewSlot:'RIGHT_SIDE'}]}}};
  throw Error('Unexpected POST '+route);
 },
 patch:async (route,body)=>{calls.push({route,body});return {data:{data:{id:'design-fixture'}}};},
 delete:async()=>{throw Error('destructive media delete is forbidden before atomic finalize');},
};
const design=load('src/api/DesignApi.ts',{
 '@/src/api/httpClient':{apiClient,getApiSessionScope:()=>1},
 './CategorySuggestionsApi':{normalizeCategoryProposal:()=>null},
 '../utils/uploadFinalizeRetry':{retryUploadCompletion:fn=>fn()},
 'react-native':{Platform:{OS:'android'}},
 'expo-file-system':{File:class {constructor(uri){this.uri=uri;}}},
 'expo/fetch':{fetch:async(url)=>{calls.push({route:'UPLOAD',url});return {ok:mode!=='upload-failure',status:mode==='upload-failure'?500:200};}},
 '@/src/api/LegalApi':{getRequiredLegalAcceptances:async()=>[],LEGAL_CONTENT_PUBLISH_DOCUMENT_KEYS:[]},
 '@/src/utils/uploadValidation':{MOBILE_UPLOAD_POLICIES:{designMedia:{}},assertValidPickedUploadAssets:()=>undefined},
 '@/src/utils/imageCompression':{compressPickedImage:async(uri,width,height,fileName,_purpose,meta)=>({uri,width,height,fileName,mimeType:meta.mimeType,fileSize:meta.fileSize,compressed:false})},
});
const asset=(id,viewSlot,existingMediaId)=>({id,uri:'file:///preview/'+id+'.png',fileName:id+'.png',mimeType:'image/png',fileSize:200,mediaKind:'image',viewSlot,existingMediaId});
const base=['front-old','back','left','right'];
const assets=[asset('new-front','FRONT'),asset('back-ui','BACK','back'),asset('left-ui','LEFT_SIDE','left'),asset('right-ui','RIGHT_SIDE','right')];
const payload={title:'Synthetic design',visibility:'PUBLIC',type:'EVERYBODY',tags:['fixture'],assets,designId:'design-fixture',originalMediaIds:base,coverMediaId:'new-front',action:'draft',draftSessionToken:'synthetic-session',draftVersion:3};
async function run(){
 mode='success';calls.length=0;
 const saved=await design.saveDesignEditor(payload);
 assert.equal(saved.id,'design-fixture');
 assert.deepEqual(calls.map(x=>x.route),['/designs/design-fixture/media/initialize','UPLOAD','/designs/design-fixture','/designs/design-fixture/finalize']);
 assert.equal(calls[0].body.manifestEdit,true);
 const final=calls.at(-1).body;
 assert.equal(final.coverIndex,0);
 assert.equal(final.draftSessionToken,'synthetic-session');
 assert.equal(final.draftVersion,undefined);
 assert.deepEqual(JSON.parse(JSON.stringify(final.mediaManifest)),{baseMediaIds:base,items:[{uploadId:'upload-new',viewSlot:'FRONT'},{mediaId:'back',viewSlot:'BACK'},{mediaId:'left',viewSlot:'LEFT_SIDE'},{mediaId:'right',viewSlot:'RIGHT_SIDE'}]});
 assert.equal(final.completions[0].fileId,'upload-new');
 mode='upload-failure';calls.length=0;
 await assert.rejects(design.saveDesignEditor(payload),/Upload failed/);
 assert.deepEqual(calls.map(x=>x.route),['/designs/design-fixture/media/initialize','UPLOAD']);
 mode='incomplete';calls.length=0;
 await assert.rejects(design.saveDesignEditor(payload),/Incomplete upload instructions/);
 assert.deepEqual(calls.map(x=>x.route),['/designs/design-fixture/media/initialize']);
 assert.throws(()=>design.buildNativeDesignMediaManifest(assets,base,[{fileId:'upload-new'}],'missing-cover'),/cover/);
 assert.throws(()=>design.buildNativeDesignMediaManifest(assets,['front-old','left','right'],[{fileId:'upload-new'}]),/changed/);
 assert.throws(()=>design.buildNativeDesignMediaManifest([asset('a','FRONT','back'),asset('b','FRONT','left')],base,[]),/own view slot/);
 const order=design.buildNativeDesignMediaManifest([assets[1],assets[0],assets[2],assets[3]],base,[{fileId:'upload-new'}],'back-ui');
 assert.equal(order.cover.coverIndex,0);
 assert.equal(order.mediaManifest.items[0].mediaId,'back');
 const keys=load('src/query/queryKeys.ts').queryKeys;
 assert.notDeepEqual(keys.brand.collections('fixture',{scope:'all'}),keys.brand.collections('fixture',{scope:'all',publicView:true}));
 assert.notDeepEqual(keys.brand.collectionDetail('fixture','store'),keys.brand.collectionDetail('fixture','store',true));
 assert.deepEqual(keys.brand.collectionDetail('fixture','design'),keys.brand.collectionDetail('fixture','design',true));
 const catalog=read('app/(tabs)/catalog/index.tsx');
 assert.match(catalog,/const visitorCollectionsQuery = useBrandCollectionsQuery\([\s\S]*?publicView: true/);
 const brand=read('src/api/BrandApi.ts');
 assert.match(brand,/args\?\.scope === 'store' && args.publicView/);
 assert.match(brand,/opts\?\.scope === 'store' && opts.publicView === true/);
 console.log('Native catalog/media: exact server manifest, atomic existing save, failure retention, incomplete instructions, cover/order and public cache separation passed');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
