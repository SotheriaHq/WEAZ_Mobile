'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const Renderer = require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');

function extract(file, name) {
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const declaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(declaration, name + ' actual source missing');
  return declaration.getText(source);
}
function compile(source, bindings) {
  const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
  const exports = {};
  const names = Object.keys(bindings);
  new Function('exports',...names,js)(exports,...names.map(n=>bindings[n]));
  return exports;
}
const opaque = {id:'saved',targetType:'PRODUCT',targetId:'opaque',createdAt:'2026-12-29',isContentAvailable:false,title:'Private title',price:99999,thumbnail:'https://example.invalid/private.jpg',productId:'private-id',brand:{id:'private-brand',firstName:'Private brand',profileImage:'https://example.invalid/avatar.jpg'}};
const legacy = {id:'public',targetType:'PRODUCT',targetId:'public-product',title:'Public listing',price:123,thumbnail:'https://example.invalid/public.jpg',brand:{id:'public-brand'}};
function normalizeFixture() {
  let resolverCalls = 0;
  const {normalizeSaved} = compile(extract('src/api/ProfileApi.ts','normalizeSaved'),{unwrap:x=>x?.data??x,resolveProfileImageSource:()=>{resolverCalls++;return {src:null};}});
  return {normalizeSaved,getResolverCalls:()=>resolverCalls};
}

test('actual ProfileApi normalizer never preserves unavailable private metadata and defaults missing flag to legacy available',()=>{
  const { normalizeSaved,getResolverCalls } = normalizeFixture();
  const result=normalizeSaved({data:{items:[opaque,legacy]}});
  assert.deepEqual(result[0],{id:'saved',targetType:'PRODUCT',targetId:'opaque',createdAt:'2026-12-29',isContentAvailable:false,title:'Unavailable item',brand:{id:'',username:'',firstName:'',lastName:''}});
  assert.equal(result[1].isContentAvailable,true);
  assert.equal(result[1].title,'Public listing');
  assert.equal(result[1].thumbnail,legacy.thumbnail);
  assert.equal(getResolverCalls(),1,'unavailable brand photo is not resolved');
  assert.equal(normalizeSaved([{...opaque,targetType:'INVALID'}]).length,0);
});

test('actual SavedDesignCard renders no private media, price, analytics or route and exposes only Unclip',async()=>{
  const pushes=[], mediaCards=[], removals=[];let scope=1,identity='actor-a:sid:1:Regular';
  const {SavedDesignCard}=compile(extract('app/(tabs)/me.tsx','SavedDesignCard')+'\nexport { SavedDesignCard };',{
    React,useTheme:()=>({theme:{colors:{surface:'#fff',border:'#ddd'}}}),getApiSessionScope:()=>scope,getApiSecurityIdentity:()=>identity,View:'View',Pressable:'Pressable',AppText:'AppText',
    tokens:{spacing:{md:12,sm:8}},UNCLIP_LABEL:'Unclip',
    UnifiedProductCard: props=>{mediaCards.push(props);return React.createElement('UnifiedProductCard',props);},
    navPerf:{tap(){},navigationCalled(){}},drillDownPush:x=>pushes.push(x),formatMoney:x=>String(x),
    routeForStoreCollectionTarget:x=>x,routeForDesignTarget:x=>x,
  });
  let mounted;
  await Renderer.act(async()=>{mounted=Renderer.create(React.createElement(SavedDesignCard,{item:opaque,width:160,onRemove:()=>removals.push('saved')}));});
  const json=JSON.stringify(mounted.toJSON());
  assert.match(json,/Unavailable item/);
  assert.doesNotMatch(json,/Private title|private\.jpg|private-id|Private brand|99999|profile_saved/);
  assert.equal(mediaCards.length,0);
  const control=mounted.root.findByType('Pressable');
  assert.equal(control.props.accessibilityLabel,'Unclip Unavailable item');
  await Renderer.act(async()=>control.props.onPress());
  assert.deepEqual(removals,['saved']);
  assert.equal(pushes.length,0);
  await Renderer.act(async()=>mounted.update(React.createElement(SavedDesignCard,{item:opaque,width:160,removing:true,onRemove:()=>{throw Error('not invoked');}})));
  assert.equal(mounted.root.findByType('Pressable').props.disabled,true);
  await Renderer.act(async()=>mounted.update(React.createElement(SavedDesignCard,{item:legacy,width:160})));
  assert.equal(mediaCards.at(-1).title,'Public listing');
  assert.equal(mediaCards.at(-1).mediaSrc,legacy.thumbnail);
  await Renderer.act(async()=>mediaCards.at(-1).onPress());
  assert.equal(pushes.at(-1).params.productId,'public-product');
  await Renderer.act(async()=>mounted.update(React.createElement(SavedDesignCard,{item:{...legacy,targetType:'DESIGN',designId:'same-target',thumbnail:'https://example.invalid/actor-a-preview.jpg'},width:160})));
  const oldCard=mediaCards.at(-1), prior=pushes.length;
  scope=2;identity='actor-b:sid:1:Regular';
  await Renderer.act(async()=>oldCard.onPress());
  assert.equal(pushes.length,prior,'old actor route and its thumbnail preview cannot be dispatched');
  await Renderer.act(async()=>mounted.unmount());
});

test('actual existing SavedItemsApi posts no private fields when removing each opaque saved target',async()=>{
  const calls=[],invalidations=[];let revisions=0;
  const {SavedItemsApi}=compile(read('src/api/SavedItemsApi.ts'),{require: name=>{
    const modules={
      '@/src/api/httpClient':{apiClient:{delete:async(...args)=>calls.push(args)},getApiSessionScope:()=>1,getApiSecurityIdentity:()=> 'own-user:sid:1:Regular'},
      '@/src/features/catalog/catalogTarget':{mapCatalogTargetForLegacyApi(){throw Error('not needed');},toSavedItemRequest(){throw Error('not needed');}},
      '@/src/query/queryClient':{queryClient:{getQueryData:()=>({id:'own-user'}),invalidateQueries:async args=>invalidations.push(args)}},
      '@/src/query/queryKeys':{queryKeys:{auth:{profile:()=>['auth']},saved:{root:id=>['saved',id]}}},
      '@/src/features/clipping/clipRevision':{markClipsChanged:()=>revisions++}
    };
    assert.ok(modules[name],name);return modules[name];
  }});
  const session={userId:'own-user',scope:1,identity:'own-user:sid:1:Regular'};
  for (const targetType of ['PRODUCT','DESIGN','COLLECTION','COLLECTION_MEDIA']) await SavedItemsApi.unsaveItem(targetType,'opaque',session);
  assert.deepEqual(calls,['PRODUCT','DESIGN','COLLECTION','COLLECTION_MEDIA'].map(targetType=>['/saved',{data:{targetType,targetId:'opaque'},_authScope:1,_securityIdentity:session.identity}]));
  assert.deepEqual(invalidations,Array(4).fill({queryKey:['saved','own-user']}));
  assert.equal(revisions,4);
});

test('actual Native API ignores late actor A same-target completion after switching to actor B',async()=>{
  const calls=[],invalidations=[];let revisions=0, scope=1, identity='actor-a:sid:1:Regular';
  let done;
  const response=new Promise(resolve=>{done=resolve;});
  const {SavedItemsApi}=compile(read('src/api/SavedItemsApi.ts'),{require: name=>{
    const modules={
      '@/src/api/httpClient':{apiClient:{delete:(...args)=>{calls.push(args);return response;}},getApiSessionScope:()=>scope,getApiSecurityIdentity:()=>identity},
      '@/src/features/catalog/catalogTarget':{}, '@/src/query/queryClient':{queryClient:{getQueryData:()=>({id:'actor-b'}),invalidateQueries:async args=>invalidations.push(args)}},
      '@/src/query/queryKeys':{queryKeys:{auth:{profile:()=>['auth']},saved:{root:id=>['saved',id]}}},
      '@/src/features/clipping/clipRevision':{markClipsChanged:()=>revisions++},
    };
    assert.ok(modules[name],name);return modules[name];
  }});
  const session={userId:'actor-a',scope,identity};
  const pending=SavedItemsApi.unsaveItem('PRODUCT','same-target',session);
  assert.deepEqual(calls,[['/saved',{data:{targetType:'PRODUCT',targetId:'same-target'},_authScope:1,_securityIdentity:session.identity}]]);
  scope=2;identity='actor-b:sid:1:Regular';
  done({});await pending;
  assert.deepEqual(invalidations,[]);
  assert.equal(revisions,0);
  await assert.rejects(SavedItemsApi.unsaveItem('PRODUCT','same-target',session),/session changed/);
  assert.equal(calls.length,1);
});

test('actual Native old render callback cannot remove the next actor’s same target, or update UI after a delayed old completion',async()=>{
  const file='app/(tabs)/me.tsx';
  const source=ts.createSourceFile(file,read(file),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  let callback;
  function find(node) {
    if(ts.isVariableDeclaration(node)&&node.name.getText(source)==='removeUnavailableClip')callback=node.initializer.arguments[0].getText(source);
    ts.forEachChild(node,find);
  }
  find(source);assert.ok(callback);
  let scope=1,identity='actor-a:sid:1:Regular';
  const effects=[],writes=[],removingSavedRef={current:null},loadRequestIdRef={current:8};
  let finish;
  const response=new Promise((resolve,reject)=>{finish={resolve,reject};});
  const sessionBindings={
    renderScope:1,renderIdentity:identity,status:'authenticated',user:{id:'actor-a'},
    getApiSessionScope:()=>scope,getApiSecurityIdentity:()=>identity,removingSavedRef,loadRequestIdRef,
    setRemovingSavedId:v=>effects.push(['busy',v]),setState:()=>effects.push(['state']),
    SavedItemsApi:{unsaveItem:(...args)=>{writes.push(args);return response;}},
    toast:{success:()=>effects.push(['success']),error:()=>effects.push(['error'])},
    CLIP_REMOVED_TOAST:'Unclipped.',CLIP_ERROR_TOAST:'Unable to update',
    load:()=>effects.push(['refetch']),
  };
  const {remove}=compile('export const remove='+callback+';',sessionBindings);
  const inFlight=remove(opaque);
  assert.deepEqual(writes,[['PRODUCT','opaque',{userId:'actor-a',scope:1,identity:'actor-a:sid:1:Regular'}]]);
  scope=2;identity='actor-b:sid:1:Regular';
  finish.reject(Error('late actor A failure'));await inFlight;
  assert.deepEqual(effects,[['busy','saved']]);
  assert.equal(loadRequestIdRef.current,8);
  await remove(opaque);
  assert.equal(writes.length,1);
});
