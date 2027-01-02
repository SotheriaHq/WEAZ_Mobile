/* Actual MarketApi transport/parser with synthetic HTTP only; no live network. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const vm=require('node:vm');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const actor=id(1),session=id(2),anchor=id(90),other=id(91);
let securityIdentity=actor+':'+session+':0:User';
let reply,hook;
const requests=[],logs=[];
const source=fs.readFileSync(path.join(__dirname,'../src/api/MarketApi.ts'),'utf8');
const moduleInstance={exports:{}};
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{
  module:moduleInstance,exports:moduleInstance.exports,URL,Date,console,__DEV__:false,
  require:request=>{
    if(request==='@/src/api/httpClient')return {getApiSecurityIdentity:()=>securityIdentity,apiClient:{get:async(url,config)=>{
      requests.push({url,config});if(hook)await hook();return {data:reply};
    }}};
    if(request==='@/src/constants/runwayCategories')return {RUNWAY_CATEGORIES:[{key:'discover',label:'Discover',requiresAuth:false}]};
    if(request==='react-native')return {Platform:{OS:'android'}};
    if(request==='@/src/features/feed/utils/feedDiagnostics')return {feedContractDevLog:(...value)=>logs.push(value)};
    if(request==='@/src/features/catalog/catalogEntity')return {resolveCatalogEntityType:()=> 'DESIGN'};
    throw Error('Unexpected dependency '+request);
  },
});
const {getMarketFeed}=moduleInstance.exports;
const item=collectionId=>({id:id(100),collectionId,entityType:'DESIGN',title:'Synthetic design',
  primaryMedia:{id:id(101),fileId:id(102),type:'IMAGE',status:'READY',displayUrl:'https://example.invalid/current.jpg'},stats:{},viewerState:{}});
const options={cursor:null,tag:'discover',counts:'combined',resumeAnchorId:anchor,resumeViewer:'authenticated',resumeSecurityIdentity:securityIdentity};
const reject=/Runway resume request is unavailable/;
async function main(){
  reply={items:[item(anchor),item(other)],hasNextPage:true,nextCursor:'rw_'+id(3)+'_20',resumeStatus:'RESTORED'};
  const resumed=await getMarketFeed(options);
  assert.equal(resumed.resumeStatus,'RESTORED');assert.equal(resumed.items[0].collectionId,anchor);
  assert.equal(requests[0].url,'/collections/market');assert.equal(requests[0].config.params.feedKey,'discover');
  assert.equal(requests[0].config.params.resumeAnchorId,anchor);assert.equal(requests[0].config.params.resumeViewer,'authenticated');
  assert.equal(requests[0].config.headers['x-runway-resume-proof'],actor);
  assert(!JSON.stringify(requests[0]).includes(session));assert(!JSON.stringify(requests[0]).includes(securityIdentity));
  const count=requests.length;
  for(const bad of [
    {resumeAnchorId:anchor},{resumeViewer:'authenticated'},{...options,resumeSecurityIdentity:null},
    {...options,resumeViewer:'guest'},{...options,resumeAnchorId:'invalid'},{...options,cursor:'not-first'},
    {...options,resumeSecurityIdentity:actor+':'+id(8)+':0:User'},
  ])await assert.rejects(getMarketFeed(bad),reject);
  await assert.rejects(getMarketFeed(options,{params:{cursor:'override'}}),reject);
  await assert.rejects(getMarketFeed(options,{headers:{'X-Runway-Resume-Proof':id(8)}}),reject);
  assert.equal(requests.length,count);
  for(const bad of [
    {items:[item(anchor)],hasNextPage:false,nextCursor:null},
    {items:[item(anchor)],hasNextPage:false,nextCursor:null,resumeStatus:'UNAVAILABLE'},
    {items:[item(other)],hasNextPage:false,nextCursor:null,resumeStatus:'RESTORED'},
    {items:[item(anchor),item(anchor)],hasNextPage:false,nextCursor:null,resumeStatus:'RESTORED'},
    {items:[{...item(anchor),primaryMedia:null}],hasNextPage:false,nextCursor:null,resumeStatus:'RESTORED'},
    {items:[item(anchor)],hasNextPage:true,nextCursor:'bad',resumeStatus:'RESTORED'},
    {items:[item(anchor)],hasNextPage:'yes',nextCursor:null,resumeStatus:'RESTORED'},
  ]){reply=bad;await assert.rejects(getMarketFeed(options),reject);}
  reply={items:[item(other)],hasNextPage:false,nextCursor:null,resumeStatus:'UNAVAILABLE'};
  assert.equal((await getMarketFeed(options)).resumeStatus,'UNAVAILABLE');
  hook=()=>{securityIdentity=actor+':'+id(8)+':0:User';};
  await assert.rejects(getMarketFeed(options),reject);hook=null;
  securityIdentity=id(7)+':'+id(8)+':0:User';
  await assert.rejects(getMarketFeed(options),reject);
  securityIdentity=null;
  const guest={...options,resumeViewer:'guest',resumeSecurityIdentity:null};
  assert.equal((await getMarketFeed(guest)).resumeStatus,'UNAVAILABLE');assert.equal(requests.at(-1).config.headers['x-runway-resume-proof'],'guest');
  reply={items:[item(other)],hasNextPage:false,nextCursor:null};
  const ordinary=await getMarketFeed({tag:'explore'});
  assert.equal(ordinary.resumeStatus,undefined);assert(!requests.at(-1).config.headers);
  assert(!Object.prototype.hasOwnProperty.call(requests.at(-1).config.params,'resumeAnchorId'));
  await getMarketFeed({tag:'explore',cursor:null,fresh:true});
  const pull=requests.at(-1).config;
  assert.equal(pull.headers['x-no-dedupe'],'1');
  assert(!Object.hasOwn(pull.params,'fresh'),'client freshness is not a server ranking field');
  await getMarketFeed({tag:'explore',cursor:'next',fresh:true});
  assert(!requests.at(-1).config.headers,'pagination never opts out with pull flag');
  const log=JSON.stringify(logs);assert(!log.includes(session));assert(!log.includes(actor));assert(!log.includes(anchor));
  console.log('Runway actual transport actor precondition, session fence, strict paired request/response and untouched ordinary route passed.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
