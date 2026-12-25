const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const React=require('react');
const {act,create}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..'),cache=new Map();
const host=name=>props=>React.createElement(name,props,props.children);
const mocks={
  react:React,
  'react-native':{View:'View',Pressable:'Pressable',StyleSheet:{create:x=>x,absoluteFill:{}},Platform:{OS:'android'},useWindowDimensions:()=>({width:390}),Animated:{View:'AnimatedView',Value:class{constructor(value){this.value=value;}},spring:()=>({start(){}})}},
  'react-native-reanimated':{default:{View:'AnimatedView'},View:'AnimatedView'},
  'expo-linear-gradient':{LinearGradient:host('Gradient')},
  '@/components/icons/AruIcon':{AruIcon:host('Icon')},
  '@/components/ui/AppText':{AppText:host('Text')},
  '@/components/ui/Button':{Button:host('Button')},
  '@/components/ui/MediaScrim':{MediaScrim:host('Scrim')},
  '@/components/ui/NewDropBadge':{NewDropBadge:host('Drop')},
  '@/components/ui/Skeleton':{Skeleton:host('Skeleton')},
  '@/components/ui/StableImage':{StableImage:host('StableImage')},
  'react-native-svg':{__esModule:true,default:host('Svg'),Circle:host('Circle')},
  '@/components/ui/LiquidGlassFill':{LiquidGlassFill:host('GlassFill')},
  './ContentReviewDecisionSheet':{ContentReviewDecisionSheet:host('ReviewDecision')},
  '@/src/utils/mediaUrlSession':{getMediaSessionEpoch:()=>1},
  '@/src/utils/money':{formatMoneyRange:(a,b)=>String(a??b??'')},
  '@/components/commerce/BagItButton':{BagItButton:host('Bag')},
  '@/src/icons/useAruMicroBounce':{useAruMicroBounce:()=>({triggerBounce(){},animatedStyle:{}})},
  '@/src/hooks/useResolvedImageUri':{useResolvedImageUri:({src})=>src,useResolvedImageAsset:({src})=>({uri:src,loading:false,refreshUri:async()=>src})},
  '@/src/theme/ThemeProvider':{useTheme:()=>({theme:{colors:{surface:'system-surface',surfaceAlt:'alternate',primary:'primary',primarySoft:'soft'}}})},
  '@/components/ui/MuseLoader':{MuseLoader:host('Loader')},
  '@/src/features/market/components/MarketEntityCards':{BrandTile:host('BrandTile'),CategoryTile:host('CategoryTile'),CollectionShelfCard:host('Shelf')},
  '@/src/prefetch/navPrefetch':{prefetchMedia(){}},
  '../marketV2Runtime':{formatMarketV2Price:n=>String(n)},
};
function load(rel){
  const file=path.resolve(root,rel);
  if(cache.has(file))return cache.get(file);
  const mod={exports:{}};
  cache.set(file,mod.exports);
  const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
  const req=name=>{
    if(mocks[name])return mocks[name];
    const base=name.startsWith('@/')?path.join(root,name.slice(2)):name.startsWith('.')?path.resolve(path.dirname(file),name):null;
    if(base){for(const ending of ['.ts','.tsx','/index.ts'])if(fs.existsSync(base+ending))return load(base+ending);}
    throw Error('Unexpected import '+name+' in '+file);
  };
  new Function('module','exports','require',code)(mod,mod.exports,req);cache.set(file,mod.exports);return mod.exports;
}
const {UnifiedProductCard}=load('components/commerce/UnifiedProductCard.tsx');
const {MarketV2Card}=load('src/features/market/v2/components/MarketV2Cards.tsx');
const {CollectionCard}=load('components/catalog/CollectionCard.tsx');
const {productMediaDimensions,resolveProductCardMediaHeight}=load('components/commerce/productCardMedia.ts');
const mediaStyle=r=>r.root.findAllByType('View').map(n=>Array.isArray(n.props.style)?n.props.style.at(-1):null).find(x=>x?.backgroundColor==='system-surface'&&typeof x.height==='number');
const clip=r=>r.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel==='Clip this piece');
let r,clipCount=0;
const base={width:160,height:240,title:'Fixture garment',mediaSrc:'https://example.invalid/piece.jpg',adaptiveMedia:true,onFavoritePress:()=>clipCount++,favoriteAccessibilityLabel:'Clip this piece',onPress(){}};
(async()=>{
  for(const [sourceWidth,sourceHeight,height] of [[800,1200,240],[1000,1000,160],[1600,900,90],[4000,1000,56],[100,1000,352]]){
    await act(async()=>{r=create(React.createElement(UnifiedProductCard,{...base,sourceWidth,sourceHeight}));});
    assert.equal(mediaStyle(r).height,height);
    assert.equal(r.root.findByType('StableImage').props.resizeMode,'contain');
    assert.equal(r.root.findAllByType('Scrim').length,0);
    const button=clip(r);
    assert.equal(button.props.style({pressed:false}).flat().find(x=>x?.backgroundColor)?.backgroundColor,'transparent');
    assert.equal(button.props.accessibilityState.selected,false);
    await act(async()=>button.props.onPress({stopPropagation(){}}));
    await act(async()=>r.unmount());
  }
  assert.equal(clipCount,5);
  await act(async()=>{r=create(React.createElement(UnifiedProductCard,{...base,favorite:true}));});
  assert.equal(mediaStyle(r).height,240);
  await act(async()=>r.root.findByType('StableImage').props.onLoad({width:1600,height:900}));
  assert.equal(mediaStyle(r).height,90);
  assert.equal(r.root.findByType('StableImage').props.resizeMode,'contain');
  assert.equal(clip(r).props.accessibilityState.selected,true);
  assert.equal(clip(r).props.style({pressed:false}).flat().find(x=>x?.backgroundColor)?.backgroundColor,'transparent');
  await act(async()=>r.update(React.createElement(UnifiedProductCard,{...base,mediaSrc:'https://example.invalid/other.jpg'})));
  assert.equal(mediaStyle(r).height,240,'different source cannot reuse decoded dimensions');
  await act(async()=>r.unmount());
  const item={id:'one',entityType:'PRODUCT',title:'Market piece',media:{url:'https://example.invalid/one.jpg',width:1000,height:1000},availability:{},price:{amount:1000,effectiveAmount:1000,currency:'NGN'},brand:{id:'brand',name:'Atelier'},stats:{}};
  const context={isClipped:()=>false,busy:{},canBag:true,ownBrandId:null,mediaPending:false,onOpen(){},onBag(){},onClip(){}};
  await act(async()=>{r=create(React.createElement(MarketV2Card,{item,width:160,height:240,position:0,rowKey:'fresh-drops',context}));});
  assert.equal(mediaStyle(r).height,160,'Fresh Drops passes source aspect to the actual shared card');
  assert.equal(r.root.findByType('StableImage').props.resizeMode,'contain');
  await act(async()=>r.unmount());
  assert.equal(productMediaDimensions(0,100),null);
  assert.equal(resolveProductCardMediaHeight(160,240,null),240);

  const collection={id:'catalogue-fixture',title:'Fixture design',status:'DRAFT',visibility:'PRIVATE',coverImage:'https://example.invalid/catalog.jpg',coverFileId:'cover',coverWidth:800,coverHeight:1200,itemCount:1,postsCount:1,likesCount:0,commentsCount:0,isAvailableInStore:false,updatedAt:'2026-12-25T00:00:00Z'};
  for(const status of ['DRAFT','PUBLISHED','IN_REVIEW','CHANGES_REQUESTED','REJECTED']){
    const item={...collection,status};
    await act(async()=>{r=create(React.createElement(CollectionCard,{collection:item,isOwner:true,isDraft:status==='DRAFT',cardWidth:160,showActions:false}));});
    const image=r.root.findByType('StableImage');
    assert.equal(image.props.resizeMode,'contain');
    assert.equal(image.props.containerStyle.at(-1).height,240);
    assert.equal(r.root.findAllByProps({testID:'owner-card-metadata-below'}).length>0,true);
    await act(async()=>r.unmount());
  }
  const unknown={...collection,coverWidth:undefined,coverHeight:undefined};
  await act(async()=>{r=create(React.createElement(CollectionCard,{collection:unknown,isOwner:true,isDraft:true,cardWidth:160,showActions:false}));});
  assert.equal(r.root.findByType('StableImage').props.containerStyle.at(-1).height,200);
  await act(async()=>r.root.findByType('StableImage').props.onLoad({width:1600,height:900}));
  assert.equal(r.root.findByType('StableImage').props.containerStyle.at(-1).height,90);
  assert.equal(r.root.findByType('StableImage').props.resizeMode,'contain');
  await act(async()=>r.unmount());
  const shop=fs.readFileSync(path.join(root,'components/catalog/BrandShopTab.tsx'),'utf8');
  assert.match(shop,/mediaFileId=\{product.coverImageId\}\s*adaptiveMedia/);
  assert.doesNotMatch(shop,/resizeMode="cover"/);
  const grid=fs.readFileSync(path.join(root,'components/catalog/InlineCardGrid.tsx'),'utf8');
  assert.match(grid,/cardHeight: estimatedCardHeight \?\? Math.round/);
  assert.match(grid,/columnWrapperStyle=\{\{ gap: columnGap, alignItems:'flex-start' \}\}/);
  const search=fs.readFileSync(path.join(root,'app/search.tsx'),'utf8');
  assert.match(search,/AppBackButton fallbackHref="\/\(tabs\)" emoji="👈"[^>]*\/>[\s\S]*?<Input[\s\S]*?density="compact"\s*reserveFeedbackSpace=\{false\}/);
  console.log('Mounted Market media: portrait, square, landscape/extreme, no crop, decoded unknown fallback, source isolation, bare selected clip; Fresh Drops uses intrinsic geometry; compact search input contract; mounted Catalogue statuses preserve intrinsic garment and footer, stable capped grid.');
})().catch(e=>{console.error(e);process.exitCode=1;});
