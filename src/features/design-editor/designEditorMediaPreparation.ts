import type { DesignEditorAsset } from '@/src/api/DesignApi';
import { compressPickedImage, discardPreparedImage, type CompressedImage } from '@/src/utils/imageCompression';

type Handle = { cancel(): void };
type Entry = {asset: DesignEditorAsset; scope:number; promise: Promise<CompressedImage|null>; result?:CompressedImage; cancelled:boolean; claimed:boolean};
export type PreparedDesignImages = ReadonlyMap<string, Promise<CompressedImage|null>> & { dispose(): Promise<void> };
const MAX_BACKGROUND_PIXELS = 12_000_000;

export function designMediaPreparationKey(asset: DesignEditorAsset, scope:number):string {
  return JSON.stringify([scope,asset.id,asset.uri,asset.mimeType,asset.fileName,asset.fileSize,asset.width??0,asset.height??0,'designMedia']);
}

export function canPrepareDesignImage(asset: DesignEditorAsset) {
  const pixels=(asset.width??0)*(asset.height??0);
  return asset.mediaKind==='image' && !asset.existingMediaId && typeof asset.uri==='string' && Boolean(asset.uri)
    && Number.isFinite(pixels) && pixels>0 && pixels<=MAX_BACKGROUND_PIXELS;
}

export function encodeDesignImage(asset:DesignEditorAsset):Promise<CompressedImage> {
  return compressPickedImage(asset.uri,asset.width??0,asset.height??0,asset.fileName,'designMedia',{mimeType:asset.mimeType,fileSize:asset.fileSize});
}

export function createDesignMediaPreparation(options:{
  schedule:(start:()=>void)=>Handle;
  currentScope:()=>number;
  mayStart:()=>boolean;
  encode?:(asset:DesignEditorAsset)=>Promise<CompressedImage>;
  discard?:(image:CompressedImage,source:string)=>void;
}) {
  const encode=options.encode??encodeDesignImage;
  const discard=options.discard??discardPreparedImage;
  const entries=new Map<string,Entry>();
  let selected=new Map<string,DesignEditorAsset>();
  let selectedScope:number|null=null;
  let scheduled:Handle|null=null;
  let paused=true;
  let running=false;

  function drop(key:string,entry:Entry) {
    entries.delete(key);
    if(entry.claimed)return;
    entry.cancelled=true;
    if(entry.result)discard(entry.result,entry.asset.uri);
  }

  function pause() {
    paused=true;
    scheduled?.cancel();
    scheduled=null;
  }

  function invalidate() {
    pause();
    selected.clear();
    selectedScope=null;
    for(const [key,entry] of entries)drop(key,entry);
  }

  function queue() {
    if(paused || running || scheduled || selectedScope===null || !options.mayStart())return;
    if(selectedScope!==options.currentScope()){invalidate();return;}
    if(![...selected.keys()].some(key=>!entries.has(key)))return;
    scheduled=options.schedule(()=>{
      scheduled=null;
      if(paused || running || selectedScope===null || !options.mayStart())return;
      if(selectedScope!==options.currentScope()){invalidate();return;}
      const next=[...selected].find(([key])=>!entries.has(key));
      if(!next)return;
      const [key,asset]=next;
      running=true;
      const scope=selectedScope;
      const entry:Entry={asset,scope,promise:Promise.resolve(null),cancelled:false,claimed:false};
      entries.set(key,entry);
      entry.promise=Promise.resolve().then(()=>entry.cancelled || options.currentScope()!==scope ? null : encode(asset)).then(image=>{
        if(!image)return null;
        if(entry.cancelled || options.currentScope()!==scope){
          discard(image,asset.uri);
          return null;
        }
        entry.result=image;
        return image;
      }).catch(()=>null).finally(()=>{
        running=false;
        queue();
      });
    });
  }

  function update(assets:readonly DesignEditorAsset[],scope:number) {
    pause();
    const expected=new Map(assets.filter(canPrepareDesignImage).map(asset=>[designMediaPreparationKey(asset,scope),asset]));
    if(scope!==options.currentScope()){invalidate();return;}
    selected=expected;
    selectedScope=scope;
    for(const [key,entry] of entries)if(!selected.has(key))drop(key,entry);
  }

  function resume() {
    paused=false;
    queue();
  }

  function claim(assets:readonly DesignEditorAsset[],scope:number):PreparedDesignImages {
    pause();
    const matches=new Map<string,Promise<CompressedImage|null>>();
    const claimed:Entry[]=[];
    if(scope===options.currentScope()){
      for(const asset of assets){
        const key=designMediaPreparationKey(asset,scope);
        const entry=entries.get(key);
        if(entry && !entry.cancelled){
          entry.claimed=true;
          entries.delete(key);
          matches.set(key,entry.promise);
          claimed.push(entry);
        }
      }
    }
    invalidate();
    let disposal:Promise<void>|null=null;
    return Object.assign(matches,{dispose:()=>{
      if (!disposal) disposal=Promise.allSettled(claimed.map(async entry=>{
        const image=await entry.promise;
        if (image) discard(image,entry.asset.uri);
      })).then(()=>{matches.clear();claimed.length=0;});
      return disposal;
    }});
  }

  return {update,resume,pause,invalidate,claim};
}
