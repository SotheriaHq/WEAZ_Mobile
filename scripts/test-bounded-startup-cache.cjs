const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const path = require('node:path');
const moduleUnderTest = { exports: {} };
const source = fs.readFileSync(path.join(__dirname,'../src/state/boundedStartupCache.ts'),'utf8');
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText,{module:moduleUnderTest,exports:moduleUnderTest.exports});
const { createBoundedStartupCache, STARTUP_CACHE_MAX_AGE, startupCacheBytes } = moduleUnderTest.exports;
(async()=>{
 const data=new Map(); let delayed=null;
 const disk={getItem:async(key)=>data.get(key)??null,setItem:async(key,value)=>{if(delayed)await delayed;data.set(key,value)},removeItem:async(key)=>{data.delete(key)}};
 const cache=createBoundedStartupCache(disk,'cache',{maxEntries:2,maxBytes:2000,maxEntryBytes:900});
 const now=Date.now();
 await cache.save('SIT:actorA:runway',{public:'A'},now-2);
 await cache.save('SIT:actorB:runway',{public:'B'},now-1);
 assert.equal((await cache.read('SIT:actorA:runway')).public,'A');
 assert.equal(await cache.read('PROD:actorA:runway'),null);
 await cache.save('SIT:actorC:runway',{public:'C'},now);
 assert.equal(await cache.read('SIT:actorA:runway'),null);
 assert.equal((await cache.read('SIT:actorB:runway')).public,'B');
 await cache.save('expired',{public:'old'},now-STARTUP_CACHE_MAX_AGE-1);
 await cache.save('future',{public:'future'},now+10000);
 await cache.save('too-big',{public:'x'.repeat(900)});
 for(const key of ['expired','future','too-big'])assert.equal(await cache.read(key),null);
 assert.ok(startupCacheBytes(data.get('cache'))<=2000);
 const cold=createBoundedStartupCache(disk,'cache',{maxEntries:2,maxBytes:2000,maxEntryBytes:900});
 assert.equal((await cold.read('SIT:actorC:runway')).public,'C');
 let resolve;delayed=new Promise(r=>resolve=r);
 const writing=cache.save('SIT:old:runway',{public:'old'}); await new Promise(r=>setTimeout(r,0));
 const clearing=cache.clear();const racingRead=cache.read('SIT:old:runway');resolve();await Promise.all([writing,clearing]);delayed=null;
 assert.equal(await racingRead,null);assert.equal(await cache.read('SIT:actorC:runway'),null);
 await cache.save('SIT:new:runway',{public:'new'});assert.equal((await cache.read('SIT:new:runway')).public,'new');
 const malformed=createBoundedStartupCache(disk,'malformed',{maxEntries:2,maxBytes:2000,maxEntryBytes:900});data.set('malformed','{bad');assert.equal(await malformed.read('a'),null);assert.equal(data.has('malformed'),false);
 // Exercise the actual Runway feed persistence module across process restarts.
 const loadFeed=()=>{
   const modules=new Map();
   function load(relative){
     const cached=modules.get(relative);if(cached)return cached.exports;
     const m={exports:{}};modules.set(relative,m);
     const body=fs.readFileSync(path.join(__dirname,'../',relative),'utf8');
     vm.runInNewContext(ts.transpileModule(body,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{module:m,exports:m.exports,__DEV__:false,require:name=>{
       if(name==='@react-native-async-storage/async-storage')return {__esModule:true,default:{...disk,getAllKeys:async()=>[...data.keys()],multiRemove:async keys=>keys.forEach(k=>data.delete(k))}};
       if(name==='@/src/api/MarketApi')return {getMarketFeed:async()=>({items:[],hasNextPage:false})};
       if(name==='@/src/api/httpClient')return {getApiEnvironmentKey:()=> 'sit'};
       if(name.endsWith('feedDiagnostics'))return {feedDevLog(){},feedDevWarn(){}};
       if(name==='@/src/utils/mediaUrlPolicy')return {hasMediaUrlSignature:url=>url.includes('?sig='),isUsableMediaUrl:()=>true};
       if(name.startsWith('@/'))return load(name.slice(2)+'.ts');
       throw new Error(name);
     },URL,console});return m.exports;
   }
   return load('src/features/feed/api/feedApi.ts');
 };
 const identity={feedType:'market',apiEnvironmentKey:'sit',userId:'A',tag:null};
 const item={id:'00000000-0000-4000-8000-000000000001',collectionId:'00000000-0000-4000-8000-000000000001',collectionTitle:'Public garment',brandId:'brand',tags:[],media:{url:'https://test.example/a.webp'},primaryMedia:{status:'READY',displayUrl:'https://test.example/a.webp',previewUrl:'https://test.example/b?sig=secret'},viewerState:{isLiked:true,canBag:true},isLiked:true};
 let feed=loadFeed();await feed.writeCachedMarketFeed(identity,{items:[item],nextCursor:'private-cursor',hasNextPage:true});
 feed=loadFeed();const cached=await feed.readCachedMarketFeed(identity);assert.equal(cached.snapshot.items.length,0);assert.equal(cached.snapshot.resume.anchorCollectionId,item.collectionId);assert.equal(cached.snapshot.resume.rows[0].title,item.collectionTitle);const persisted=data.get('wiez.public.feed.v4');assert.ok(persisted);for(const forbidden of ['viewerState','canBag','isLiked','primaryMedia','previewUrl','https://','sig=secret','private-cursor'])assert.ok(!persisted.includes(forbidden),forbidden);assert.equal(cached.snapshot.nextCursor,null);assert.equal(cached.snapshot.hasNextPage,false);
 assert.equal(await feed.readCachedMarketFeed({...identity,userId:'B'}),null);assert.equal(await feed.readCachedMarketFeed({...identity,apiEnvironmentKey:'prod'}),null);
 await feed.clearCachedMarketFeed();feed=loadFeed();assert.equal(await feed.readCachedMarketFeed(identity),null);
 console.log('Bounded startup cache: cold and warm reads, actor/environment isolation, TTL, byte/entry caps, malformed disk, in-flight save/logout race and new identity verified.');
})().catch(e=>{console.error(e);process.exitCode=1;});
