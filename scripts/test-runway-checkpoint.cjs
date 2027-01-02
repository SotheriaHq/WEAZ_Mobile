/* Checkpoint process-recreation model; native bridge and physical Android still require device proof. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../src/features/feed/utils/runwayCheckpoint.ts'),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const disk=new Map();
let environment='sit',securityIdentity=id(1)+':'+id(2)+':0:User',now=1000000;
let pendingWrite;
let defer=false,fail=false;
const storage={
  getItem:async key=>disk.get(key)??null,
  setItem:async(key,value)=>{
    if(fail)throw Error('synthetic storage error');
    if(defer){await new Promise(resolve=>{pendingWrite=()=>{disk.set(key,value);resolve();};});return;}
    disk.set(key,value);
  },
  getAllKeys:async()=>[...disk.keys()],
  multiRemove:async keys=>{for(const key of keys)disk.delete(key);},
};
function newProcess(){
  const module={exports:{}};
  vm.runInNewContext(code,{module,exports:module.exports,JSON,Date,Map,Promise,encodeURIComponent});
  return module.exports.createRunwayCheckpointStore(storage,()=>({environment,securityIdentity}),()=>now);
}
const viewer={userId:id(1),apiEnvironmentKey:'sit',securityIdentity};
const identity={...viewer,tag:'african-casual',feedType:'market'};
const settle=async()=>{for(let i=0;i<5&&!pendingWrite;i++)await Promise.resolve();assert(pendingWrite);};
async function main(){
  const first=newProcess();
  assert.equal(await first.persist(identity,id(90)),true);
  let restored=await newProcess().read(viewer);
  assert.equal(restored.anchorCollectionId,id(90));assert.equal(restored.tag,'african-casual');
  assert.equal(JSON.stringify(restored),JSON.stringify({tag:'african-casual',anchorCollectionId:id(90),savedAt:now,revision:restored.revision}));
  assert.equal(typeof restored.revision,'string');
  const raw=[...disk.values()][0];assert(!/media|url|token|cursor|title|viewerState/i.test(raw));
  defer=true; const delayed=first.persist({...identity,tag:'casual-style'},id(93));await settle();
  // New process starts before the native write acknowledges; only the prior atomic record is visible.
  assert.equal((await newProcess().read(viewer)).anchorCollectionId,id(90));
  pendingWrite();pendingWrite=null;defer=false;assert.equal(await delayed,true);
  assert.equal((await newProcess().read(viewer)).anchorCollectionId,id(93));
  fail=true;assert.equal(await first.persist(identity,id(94)),false);fail=false;
  assert.equal((await newProcess().read(viewer)).anchorCollectionId,id(93));
  securityIdentity=id(1)+':'+id(3)+':0:User';
  assert.equal(await newProcess().read(viewer),null,'old captured same-account session cannot read new scope');
  assert.equal(await first.persist(identity,id(96)),false,'old captured same-account session cannot write new scope');
  const newViewer={...viewer,securityIdentity};
  assert.equal(await newProcess().read(newViewer),null,'new scope has no old checkpoint');
  const second=newProcess();assert.equal(await second.persist({...identity,securityIdentity},id(97)),true);
  assert.equal((await second.read(newViewer)).anchorCollectionId,id(97));
  assert.equal(await first.persist(identity,id(98)),false);
  securityIdentity=id(1)+':'+id(3)+':1:User';
  assert.equal(await second.read(newViewer),null,'old authVersion cannot read');
  assert.equal(await second.persist({...identity,securityIdentity:newViewer.securityIdentity},id(99)),false,'old authVersion cannot write');
  securityIdentity=id(4)+':'+id(5)+':0:User';
  assert.equal(await newProcess().read(viewer),null,'other actor cannot read old key');
  securityIdentity=id(1)+':'+id(2)+':0:User';environment='production-fixture';
  assert.equal(await newProcess().read(viewer),null);
  environment='sit';securityIdentity=null;
  assert.equal(await first.read(viewer),null);
  const guest={userId:null,apiEnvironmentKey:'sit',securityIdentity:null,tag:'explore',feedType:'market'};
  assert.equal(await first.persist(guest,id(7)),true);
  assert.equal((await newProcess().read(guest)).anchorCollectionId,id(7));
  securityIdentity=id(1)+':'+id(2)+':0:User';
  assert.equal(await newProcess().read(guest),null);
  now+=24*60*60_000;assert.equal(await newProcess().read(viewer),null);
  now-=24*60*60_000;
  // In-flight exact old session write cannot acknowledge after same-user session rotation.
  defer=true;const transition=first.persist(identity,id(94));await settle();
  securityIdentity=id(1)+':'+id(3)+':1:User';pendingWrite();pendingWrite=null;defer=false;
  assert.equal(await transition,false);assert.equal(await first.read(viewer),null);
  securityIdentity=viewer.securityIdentity;
  // Logout purge waits for in-flight exact old write and removes it.
  defer=true;const old=first.persist(identity,id(95));await settle();
  const cleared=first.clear();securityIdentity=id(4)+':'+id(5)+':0:User';
  pendingWrite();pendingWrite=null;defer=false;
  assert.equal(await old,false);assert.equal(await cleared,true);assert.equal(disk.size,0);
  securityIdentity=id(1)+':'+id(2)+':0:User';
  assert.equal(await newProcess().read(viewer),null);
  assert.equal(await first.persist(identity,'invalid'),false);
  assert.equal(await first.persist({...identity,tag:'x\u0000bad'},id(1)),false);
  // An authoritative UNAVAILABLE response can consume only its exact captured record.
  assert.equal(await first.persist(identity,id(100)),true);
  const captured=await newProcess().read(viewer);
  assert.equal(await first.persist(identity,id(100)),true); // same tag, anchor, timestamp: distinct newer record
  const newer=await newProcess().read(viewer);
  assert.notEqual(newer.revision,captured.revision);
  assert.equal(await first.consume(viewer,captured),false);
  assert.equal((await newProcess().read(viewer)).revision,newer.revision);
  assert.equal(await first.consume(viewer,newer),true);
  assert.equal(await newProcess().read(viewer),null,'next cold launch will not repeat authoritative unavailable');
  assert.equal(await first.consume(viewer,newer),false,'duplicate unavailable response is harmless');
  assert.equal(await first.persist(identity,id(101)),true);
  const previous=await first.read(viewer);
  defer=true;const queued=first.persist(identity,id(102));await settle();
  const oldUnavailable=first.consume(viewer,previous);
  pendingWrite();pendingWrite=null;defer=false;
  assert.equal(await queued,true);assert.equal(await oldUnavailable,false);
  const active=await first.read(viewer);assert.equal(active.anchorCollectionId,id(102));
  securityIdentity=id(1)+':'+id(3)+':1:User';
  assert.equal(await first.consume(viewer,active),false,'switched same-user session cannot clear captured scope');
  securityIdentity=viewer.securityIdentity;
  assert.equal((await first.read(viewer)).revision,active.revision);
  assert.equal(await first.consume(viewer,active),true);
  assert.equal(await newProcess().read(viewer),null);
  // Guest cold bootstrap clears private and other-environment records, but
  // must not erase the exact same environment's public location checkpoint.
  securityIdentity=identity.securityIdentity;
  assert.equal(await first.persist(identity,id(103)),true);
  securityIdentity=null;
  assert.equal(await first.persist(guest,id(12)),true);
  environment='other';assert.equal(await first.persist({...guest,apiEnvironmentKey:'other'},id(13)),true);
  environment='sit';const boot=newProcess();
  await boot.clear(true);
  assert.equal((await newProcess().read(guest)).anchorCollectionId,id(12));
  securityIdentity=identity.securityIdentity;assert.equal(await boot.read(viewer),null);
  securityIdentity=null;environment='other';assert.equal(await boot.read({...guest,apiEnvironmentKey:'other'}),null);
  environment='sit';await boot.clear();assert.equal(await boot.read(guest),null,'actual logout purges guest too');
  console.log('Runway durable checkpoint modeled native acknowledgement, interrupted-write prior record, filter/actor/session/environment and expiry/logout fencing passed.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
