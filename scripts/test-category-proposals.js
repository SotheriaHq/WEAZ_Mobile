const assert=require('node:assert/strict');
const path=require('node:path');
const {createScriptRequire}=require('./helpers/mobile-script-require');
const repoRoot=path.resolve(__dirname,'..');
const proposal={id:'proposal-1',name:'Dresses & Gowns',garmentTypeName:'Fit-and-Flare',status:'PENDING'};
const calls=[];
let authScope = 1;
let changeScopeOnInitialize = false;
const apiClient={
  get:async(url,options)=>{calls.push({method:'GET',url,options});return{data:{data:url.includes('/suggestions/')?{items:[proposal],nextCursor:'next-page'}:{id:'design-1',title:'Jacket',pendingCategorySuggestion:proposal,categoryId:null,categoryTypeId:null,status:'DRAFT',medias:[]}}};},
  post:async(url,body,options)=>{calls.push({method:'POST',url,body,options});if (changeScopeOnInitialize && url==='/designs/initialize') authScope++;return{data:{data:url==='/categories/suggestions'?proposal:url==='/designs/initialize'?{id:'design-1',uploads:[]}:{id:'design-1',title:'Jacket',pendingCategorySuggestion:proposal,categoryId:null,categoryTypeId:null,status:'DRAFT',medias:[]}}};},
};
const requireSource=createScriptRequire({repoRoot,mocks:{
  '@/src/api/httpClient':{apiClient,getApiSessionScope:()=>authScope,getApiEnvironmentKey:()=> 'synthetic-sit',getApiSecurityIdentity:()=> 'synthetic-actor:session:1:BRAND'},'react-native':{Platform:{OS:'ios'}},
  'expo-file-system':{File:class{constructor(){throw Error('Unexpected file I/O');}}},
  'expo/fetch':{fetch:()=>{throw Error('Unexpected storage I/O');}},
},globals:{setTimeout,clearTimeout,AbortSignal,AbortController}});
async function main(){
  const proposals=requireSource('@/src/api/CategorySuggestionsApi');
  const controller=new AbortController();
  const page=await proposals.listCategorySuggestions('cursor-1',controller.signal);
  assert.equal(page.items[0].garmentTypeName,'Fit-and-Flare');assert.equal(page.nextCursor,'next-page');
  assert.equal(calls[0].options.params.limit,25);assert.equal(calls[0].options.params.cursor,'cursor-1');assert.equal(calls[0].options.signal,controller.signal);
  const saved=await proposals.submitCategorySuggestion({name:proposal.name,garmentTypeName:proposal.garmentTypeName,description:'A garment family.'});
  assert.equal(saved.id,proposal.id);assert.equal(calls[1].body.garmentTypeName,proposal.garmentTypeName);
  assert.equal(proposals.normalizeCategoryProposal({id:'unknown',name:'Broken',status:'UNRECOGNIZED'}),null);
  const designs=requireSource('@/src/api/DesignApi');
  const payload={title:'Jacket',visibility:'PRIVATE',type:'FEMALE',tags:['jacket'],pendingCategorySuggestionId:proposal.id,assets:[],action:'draft'};
  const result=await designs.saveDesignEditor(payload);
  const initialize=calls.find(call=>call.url==='/designs/initialize');
  const finalize=calls.find(call=>call.url==='/designs/design-1/finalize');
  assert.equal(initialize.body.pendingCategorySuggestionId,proposal.id);assert.equal(initialize.body.categoryId,undefined);
  assert.equal(finalize.body.designMetadata.pendingCategorySuggestionId,proposal.id);assert.equal(finalize.body.action,'draft');
  assert.equal(result.detail.pendingCategoryProposal.garmentTypeName,proposal.garmentTypeName);
  assert.equal(result.detail.categoryId,'');
  assert.equal(initialize.options._authScope, 1);
  assert.equal(finalize.options._authScope, 1);
  changeScopeOnInitialize = true;
  const before = calls.length;
  await assert.rejects(designs.saveDesignEditor(payload), /sign-in changed/);
  assert.deepEqual(calls.slice(before).map(call=>call.url), ['/designs/initialize']);
  assert.equal(calls.some(call=>call.method==='GET' && call.url==='/designs/design-1'),false,'Read the committed finalize response');
  console.log('Native category proposal contracts passed: paging, cancellation, envelopes, pair submission, draft metadata and detail hydration.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
