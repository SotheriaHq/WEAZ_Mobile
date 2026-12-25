const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const {act,create}=require('react-test-renderer');
const ts=require('typescript');
global.IS_REACT_ACT_ENVIRONMENT=true;
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../components/ui/StableImage.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
let epoch=0,environment='sit',authorized=true;
const listeners=new Set();
const modules={
 react:React,
 'react-native':{View:'View',StyleSheet:{create:x=>x,absoluteFill:{}}},
 'expo-image':{Image:props=>React.createElement('ExpoImage',props)},
 '@/src/hooks/useResolvedImageUri':{useResolvedImageAsset:({src})=>({uri:authorized?src:null,refreshUri:async()=>null})},
 '@/src/utils/mediaUrlPolicy':{getMediaUrlIdentity:uri=>uri.split('?')[0],isRenewableMediaUrl:uri=>Boolean(uri?.includes('?sig='))},
 '@/src/api/httpClient':{getApiEnvironmentKey:()=>environment},
 '@/src/utils/mediaUrlSession':{getMediaSessionEpoch:()=>epoch,subscribeMediaSession:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}},
 '@/src/components/media/AspectAwareMedia':{AspectAwareMedia:props=>React.createElement('AspectAwareMedia',props)}
};
const moduleShim={exports:{}};
new Function('module','exports','require',code)(moduleShim,moduleShim.exports,n=>modules[n]??require(n));
const StableImage=moduleShim.exports.StableImage;
const one='https://test.invalid/a.jpg?sig=one',rotated='https://test.invalid/a.jpg?sig=two',different='https://test.invalid/b.jpg?sig=three';
const createProps=uri=>({uri,cacheKey:'same-file',cachePolicy:'memory-disk'});
async function run(){
 let view;
 await act(async()=>{view=create(React.createElement(StableImage,createProps(one)));});
 const images=()=>view.root.findAllByType('ExpoImage');
 assert.equal(images().length,1);
 const initial=images()[0].props;
 assert.equal(initial.cachePolicy,'memory','generic signed source cannot access disk');
 assert.equal(initial.transition,0,'signed warm reentry has no fade');
 await act(async()=>view.update(React.createElement(StableImage,createProps(rotated))));
 assert.equal(images().length,1,'signature rotation does not retain two pictures');
 assert.equal(images()[0].props.source.cacheKey,initial.source.cacheKey,'same asset uses stable scoped memory key');
 assert.equal(images()[0].props.recyclingKey,initial.recyclingKey);
 await act(async()=>view.update(React.createElement(StableImage,createProps(different))));
 assert.equal(images().length,1);
 assert.equal(images()[0].props.source.uri,different);
 assert.notEqual(images()[0].props.source.cacheKey,initial.source.cacheKey,'asset path changes cache identity');
 authorized=false;
 await act(async()=>{epoch++;for(const fn of listeners)fn();});
 assert.equal(images().length,0,'authorization change removes image immediately');
 authorized=true;
 await act(async()=>view.update(React.createElement(StableImage,createProps(one))));
 assert.notEqual(images()[0].props.source.cacheKey,initial.source.cacheKey,'new actor epoch cannot reuse memory identity');
 const actorKey=images()[0].props.source.cacheKey; environment='other';
 await act(async()=>view.update(React.createElement(StableImage,createProps(one))));
 assert.notEqual(images()[0].props.source.cacheKey,actorKey,'environment cannot reuse memory identity');
 await act(async()=>view.unmount());
 console.log('Mounted generic image: immediate fallback, single layer, signature rotation, asset/session/environment isolation, and memory-only policy passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
