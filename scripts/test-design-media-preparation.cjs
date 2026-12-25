const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..');
function load(relative,mocks={}){
  const filename=path.join(root,relative),mod={exports:{}};
  const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  new Function('module','exports','require',code)(mod,mod.exports,name=>name in mocks?mocks[name]:require(name));
  return mod.exports;
}
const compression={compressPickedImage:()=>{throw Error('fixture must inject codec');},discardPreparedImage(){}};
const {createDesignMediaPreparation,canPrepareDesignImage,designMediaPreparationKey}=load('src/features/design-editor/designEditorMediaPreparation.ts',{'@/src/utils/imageCompression':compression});
const a=(id,width=4000,height=3000)=>({id,uri:'file:///fixture/'+id+'.jpg',fileName:id+'.jpg',mimeType:'image/jpeg',fileSize:4500000,width,height,mediaKind:'image'});
const encoded=asset=>({uri:'file:///fixture/prepared-'+asset.id+'.jpg',width:asset.width,height:asset.height,mimeType:asset.mimeType,fileName:asset.fileName,fileSize:900000,compressed:true});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function harness(){
  let scope=1,active=true,running=0,maxRunning=0;
  const scheduled=[],calls=[],discarded=[];
  const manager=createDesignMediaPreparation({
    currentScope:()=>scope, mayStart:()=>active,
    schedule:start=>{const task={start,cancelled:false};scheduled.push(task);return{cancel(){task.cancelled=true;}};},
    encode:asset=>{running++;maxRunning=Math.max(running,maxRunning);return new Promise(resolve=>calls.push({asset,resolve:image=>{running--;resolve(image);}}));},
    discard:(image,source)=>discarded.push({image,source}),
  });
  const step=async()=>{const task=scheduled.find(entry=>!entry.cancelled&&!entry.used);if(task){task.used=true;task.start();}await tick();};
  return{manager,calls,discarded,scheduled,step,setScope:value=>{scope=value;},setActive:value=>{active=value;},max:()=>maxRunning};
}
(async()=>{
  const picker=load('src/features/design-editor/designEditorMediaFlow.ts',{
    'expo-image-picker':{UIImagePickerPresentationStyle:{FULL_SCREEN:'FULL_SCREEN'}},
    '@/src/utils/uploadValidation':{MOBILE_UPLOAD_POLICIES:{designMedia:{allowedMimeTypes:['image/jpeg'],allowedExtensions:['jpg']}},validatePickedUploadAssets:(assets)=>{
      assert.equal(assets[0].fileSize,undefined,'oversize pick is validated after actual compression');
      assert.equal(assets[1].fileSize,2500,'video size stays subject to picker validation');
      return [];
    }},
    './designCreationRules':{DESIGN_EDITOR_MAX_MEDIA:6,MEDIA_VIEW_SLOT_OPTIONS:[{value:'FRONT'},{value:'BACK'}]},
  });
  const picked=await picker.pickDesignEditorMediaAssets({source:'library',pick:async()=>({status:'success',assets:[{uri:'file:///fixture/photo.jpg',fileSize:4500000,width:4000,height:3000,type:'image',mimeType:'image/jpeg'},{uri:'file:///fixture/video.mp4',fileSize:2500,type:'video',mimeType:'video/mp4'}],isCurrent:()=>true})});
  assert.equal(picked.status,'success');
  assert.equal(picked.assets[0].fileSize,4500000,'known bytes retained for save without another metadata read');
  assert.equal(picked.assets[0].width,4000);
  assert.equal(picked.assets[1].fileSize,2500);
  assert.equal(picked.assets[0].uri,'file:///fixture/photo.jpg','local preview remains original');

  const h=harness();
  const first=a('first'), second=a('second'), huge=a('huge',8000,6000),unknown=a('unknown',0,0);
  assert.equal(canPrepareDesignImage(first),true);
  assert.equal(canPrepareDesignImage(huge),false);
  assert.equal(canPrepareDesignImage(unknown),false);
  assert.equal(canPrepareDesignImage({...first,existingMediaId:'server'}),false);
  assert.equal(canPrepareDesignImage({...first,mediaKind:'video'}),false);
  h.manager.update([first,second,huge,unknown],1);
  h.manager.resume();
  assert.equal(h.calls.length,0,'selection returns before any local compression');
  await h.step();
  assert.deepEqual(h.calls.map(x=>x.asset.id),['first']);
  h.manager.update([second,huge],1);
  h.manager.resume();
  await h.step();
  assert.equal(h.calls.length,1,'no second encode while first in flight');
  h.calls[0].resolve(encoded(first));await tick();
  assert.equal(h.discarded.length,1,'deselected generated output discarded');
  assert.equal(h.discarded[0].source,first.uri);
  await h.step();
  assert.deepEqual(h.calls.map(x=>x.asset.id),['first','second']);
  const claimed=h.manager.claim([second,huge],1);
  h.manager.invalidate();
  assert.equal(claimed.size,1);
  h.calls[1].resolve(encoded(second));await tick();
  assert.equal((await claimed.get(designMediaPreparationKey(second,1))).uri,encoded(second).uri);
  assert.equal(claimed.has(designMediaPreparationKey({...second,uri:'file:///fixture/changed.jpg'},1)),false);
  assert.equal(h.discarded.length,1,'claimed save output survives editor teardown');
  await claimed.dispose(); await claimed.dispose();
  assert.equal(h.discarded.length,2,'save settle disposes claimed output exactly once');
  assert.equal(h.discarded[1].source,second.uri);
  assert.equal(claimed.size,0);
  assert.equal(h.max(),1);
  assert.equal(h.calls.some(x=>x.asset.id==='huge'),false,'48MP skipped in low-memory idle path');

  const early=harness(); early.manager.update([first],1);early.manager.resume();await early.step();
  const earlyClaim=early.manager.claim([first],1);
  const disposed=earlyClaim.dispose();
  assert.equal(early.discarded.length,0,'an unfinished encode is never deleted in use');
  early.calls[0].resolve(encoded(first)); await disposed;
  assert.equal(early.discarded.length,1,'failure before upload disposes output once prepared');
  const switched=harness();
  switched.manager.update([first,second],1);switched.manager.resume();
  await switched.step();switched.setScope(2);
  switched.manager.update([second],2);switched.manager.resume();
  switched.calls[0].resolve(encoded(first));await tick();
  assert.equal(switched.discarded.length,1);
  await switched.step();
  assert.deepEqual(switched.calls.map(x=>x.asset.id),['first','second']);
  switched.manager.invalidate();
  switched.calls[1].resolve(encoded(second));await tick();
  assert.equal(switched.discarded.length,2,'back/account teardown releases unclaimed generated output');

  const back=harness();back.manager.update([first],1);back.manager.resume();back.manager.invalidate();await back.step();
  assert.equal(back.calls.length,0,'back cancels queued background work before encoding');
  const background=harness();background.manager.update([first],1);background.manager.resume();background.setActive(false);await background.step();
  assert.equal(background.calls.length,0,'background process does not start an encode');
  const provider=fs.readFileSync(path.join(root,'src/features/design-editor/DesignEditorProvider.tsx'),'utf8');
  const api=fs.readFileSync(path.join(root,'src/api/DesignApi.ts'),'utf8');
  assert.match(provider,/requestAnimationFrame\(\(\)=>\{[\s\S]*?InteractionManager.runAfterInteractions\(start\)/);
  assert.match(provider,/mediaPreparation.claim\(assets, initiatingScope\)[\s\S]*?saveDesignEditor\([\s\S]*?preparedMedia/);
  assert.match(api,/await preparedMedia\?\.get\(designMediaPreparationKey\(asset,initiatingScope\)\)[\s\S]*?warmed \?\? await compressPickedImage/);
  assert.match(api,/assertValidPickedUploadAssets\(localAssets/);
  assert.match(api,/await Promise.allSettled\([\s\S]*?if \(failed\) throw failed.reason/);
  assert.match(api,/finally \{\s*void preparedMedia\?\.dispose\(\)/);
  assert.match(provider,/finally \{\s*void preparedMedia.dispose\(\)/);
  console.log('Design media preparation: picker preserves source bytes and immediate URI; one idle encoder max, 48MP/unknown excluded, deselect/back/session cancellation, exact claimed save handoff, unchanged upload validation. Synthetic codec measurements: 2 started, 1 max concurrent, 1 reused at save.');
})().catch(error=>{console.error(error);process.exitCode=1;});
