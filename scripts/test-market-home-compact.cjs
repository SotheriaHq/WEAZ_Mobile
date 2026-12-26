const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const ts=require('typescript');
const React=require('react');const {act,create}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..'),cache=new Map();
const host=name=>props=>React.createElement(name,props,props.children);
const mocks={
 react:React,'react-native':{View:'View',ScrollView:'ScrollView',Pressable:'Pressable',
 FlatList:({data,renderItem,keyExtractor,...props})=>React.createElement('FlatList',{data,renderItem,keyExtractor,...props},data.map((item,index)=>React.createElement(React.Fragment,{key:keyExtractor(item,index)},renderItem({item,index})))),
 StyleSheet:{create:x=>x,absoluteFill:{}},Platform:{OS:'android'}},
 '@/components/ui/AppText':{AppText:host('AppText')},
 '@/components/ui/InlineNavLink':{SeeMoreLink:host('SeeMoreLink')},
 '@/components/ui/Skeleton':{Skeleton:host('Skeleton')},
 '@/components/commerce/UnifiedProductCard':{PRODUCT_CARD_BODY_HEIGHT:90},
 '@/src/features/market/components/MarketEntityCards':{CategoryTile:host('CategoryTile')},
 '@/src/theme/ThemeProvider':{useTheme:()=>({theme:{colors:{primary:'#9333EA',primarySoft:'#ede9fe'}}})},
 '@/components/ui/LiquidGlassFill':{LiquidGlassFill:host('LiquidGlassFill')},
 '@/components/ui/AppBottomSheet':{AppBottomSheet:({children,footer,...props})=>React.createElement('AppBottomSheet',props,children,footer)},
 '@/components/ui/Button':{Button:host('Button')},
 '@/components/ui/Input':{Input:host('Input')},
 '@/components/ui/MuseLoader':{MuseLoader:host('MuseLoader')},
 '@/components/ui/FilterChip':{FilterChip:host('FilterChip')},
};
function load(rel){
 const file=path.resolve(root,rel);if(cache.has(file))return cache.get(file);
 const m={exports:{}};cache.set(file,m.exports);
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true},fileName:file}).outputText;
 const req=name=>{
  if(mocks[name])return mocks[name];
  if(name==='./MarketV2Cards')return {MarketV2Card:host('MarketV2Card')};
  if(name==='../marketV2Runtime')return {useLatest:value=>{const r=React.useRef(value);r.current=value;return r;},formatMarketV2Price:n=>String(n)};
  const base=name.startsWith('@/')?path.join(root,name.slice(2)):name.startsWith('.')?path.resolve(path.dirname(file),name):null;
  if(base){for(const ending of ['.ts','.tsx','/index.ts'])if(fs.existsSync(base+ending))return load(base+ending);}
  throw Error('Unexpected import '+name+' in '+file);
 };
 new Function('module','exports','require',code)(m,m.exports,req);cache.set(file,m.exports);return m.exports;
}
const policy=load('src/features/market/v2/marketV2Contract.ts');
const {MarketV2PiecesPreview,MarketV2StyleRail}=load('src/features/market/v2/components/MarketV2Sections.tsx');
const {MarketV2FilterSheet,MarketV2FilterHost}=load('src/features/market/v2/components/MarketV2FilterSheet.tsx');
const {FilterChip}=load('components/ui/FilterChip.tsx');
const item=(id,entityType='PRODUCT')=>({id,entityType,title:id,target:{type:entityType,id},position:null,category:entityType==='CATEGORY'?{id}:null});
const facet=(value,label,count=1,disabled=false)=>({value,label,count,disabled,categoryId:null});
const pieces=[item('a'),item('b','DESIGN'),item('c'),item('d'),item('brand','BRAND')];
const cards=[item('category-a','CATEGORY'),item('category-b','CATEGORY')];
const facets=[facet('category-a','A'),facet('category-c','C'),facet('category-d','D',2),facet('zero','Zero',0),facet('disabled','Disabled',2,true)];
const section={key:'shop-by-style',title:'Shop by Style',items:cards,viewAll:{enabled:true,label:'Explore Styles'},personal:false};
assert.equal(policy.MARKET_V2_HOME_PREVIEW_LIMIT,3);
assert.deepEqual(policy.marketV2HomePreview(pieces).map(x=>x.id),['a','b','c']);
assert.deepEqual(policy.marketV2HomePreview([pieces[0],pieces[0],pieces[1],pieces[2]]).map(x=>x.id),['a','b','c']);
assert.deepEqual(policy.marketV2StyleEntries(cards,facets).map(x=>[x.key,x.kind]),[['category-a','server'],['category-b','server'],['category-c','facet'],['category-d','facet']]);
assert.deepEqual([0,1,2,3].map(n=>policy.marketV2BackgroundRetryDelay(n,{kind:'offline'},null)),[5000,15000,45000,null]);
assert.equal(policy.marketV2BackgroundRetryDelay(0,{kind:'server'},403),null);
assert.equal(policy.marketV2BackgroundRetryDelay(0,{kind:'invalid-filter'},400),null);
assert.equal(policy.marketV2BackgroundRetryDelay(1,{kind:'busy'},429),15000);
assert.equal(policy.marketV2BackgroundRetryDelay(1,{kind:'server'},503),15000);
assert.deepEqual(policy.marketV2HomeRetryPlan(0,{kind:'offline'},null,null,null),{parts:{sections:true,catalogue:false},transient:true,delay:5000});
assert.deepEqual(policy.marketV2HomeRetryPlan(1,null,null,{kind:'busy'},429),{parts:{sections:false,catalogue:true},transient:true,delay:15000});
assert.equal(policy.marketV2HomeRetryPlan(0,{kind:'offline'},null,{kind:'invalid-filter'},400).delay,null);
assert.equal(policy.marketV2HomeRetryPlan(3,{kind:'offline'},null,null,null).delay,null);
let view,opened=0,style=null,seen=null;
const context={};
async function run(){
  for(const n of [1,2,3,5]){
    await act(async()=>{view=create(React.createElement(MarketV2PiecesPreview,{items:pieces.slice(0,n),screenWidth:390,context,onViewAll:()=>opened++}));});
    const actual=view.root.findAllByType('MarketV2Card').map(x=>x.props.item.id);
    assert.deepEqual(actual,pieces.slice(0,Math.min(n,3)).map(x=>x.id));
    assert.equal(view.root.findByType('SeeMoreLink').props.ofWhat,'Market Pieces');
    assert.equal(view.root.findByType('ScrollView').props.horizontal,true);
    await act(async()=>view.root.findByType('SeeMoreLink').props.onPress());
    await act(async()=>view.unmount());
  }
  assert.equal(opened,4);
  await act(async()=>{view=create(React.createElement(MarketV2StyleRail,{section,facets,screenWidth:390,context,onOpenCategory:x=>style=x,onViewAll:()=>opened++,impressions:{setRowCards:(_,x)=>seen=x}}));});
  const list=view.root.findByType('FlatList');
  assert.equal(list.props.horizontal,true);
  assert.deepEqual(list.props.data.map(x=>x.key),['category-a','category-b','category-c','category-d']);
  const supplement=view.root.findAllByType('CategoryTile');
  assert.equal(supplement.length,2);assert.deepEqual(supplement[0].props.cover,{});
  await act(async()=>supplement[0].props.onPress());
  assert.equal(style.value,'category-c');
  list.props.onViewableItemsChanged({viewableItems:list.props.data.map((item,index)=>({item,index,isViewable:true}))});
  assert.deepEqual(seen.map(x=>x.key),['CATEGORY:category-a','CATEGORY:category-b']);
  await act(async()=>view.unmount());

  await act(async()=>{view=create(React.createElement(FilterChip,{label:'Women',selected:true,solidSelection:true,onPress(){}}));});
  assert.equal(view.root.findByType('Pressable').props.accessibilityState.selected,true);
  assert.equal(view.root.findAllByType('LiquidGlassFill').length,0);
  assert.ok(view.root.findAllByType('View').some(x=>Array.isArray(x.props.style)&&x.props.style.some(y=>y?.backgroundColor==='#9333EA')));
  await act(async()=>view.update(React.createElement(FilterChip,{label:'Women',selected:false,solidSelection:true,onPress(){}})));
  assert.equal(view.root.findAllByType('LiquidGlassFill').length,1);
  await act(async()=>view.unmount());

  // Mount every facet family with distinctive counts; they must never reach
  // shopper chips, even if a background refresh supplies new counts.
  const suppliedFacets={
    ...Object.fromEntries(['categories','categoryTypes','brands','colors','sizes','tags'].map((k,i)=>[k,[facet(k,k,98760+i),facet(k+'-disabled',k+' disabled',0,true)]])),
    audience:['MEN','WOMEN','UNISEX'].map((value,i)=>facet(value,value,98771+i)),
    fulfilment:['READY_TO_WEAR','MADE_TO_ORDER'].map((value,i)=>facet(value,value,98774+i)),
    onSale:[],inStockOnly:[],
    dimensions:[{key:'sample',name:'Detail',isMulti:true,values:[facet('sample','Detail sample',98776)]}],
    price:{min:1000,max:2000,currency:'NGN',bands:[{min:1000,max:2000,count:98777}]},
    customFitAnySize:false,truncation:{category:{returned:2,available:98778}},
  };
  const countProps={visible:true,filters:{},sort:null,sortMenu:[policy.MARKET_V2_SORTS[0]],defaultSort:null,facets:suppliedFacets,facetsLoading:false,facetsError:null,onClose(){},onApply(){}};
  await act(async()=>{view=create(React.createElement(MarketV2FilterSheet,countProps));});
  const chips=()=>view.root.findAllByType('FilterChip');
  const labels=()=>chips().map(x=>x.props.label);
  const firstLabels=labels();
  assert.ok(firstLabels.includes('1000 to 2000') && firstLabels.includes('Detail sample'));
  assert.ok(firstLabels.includes('categories') && firstLabels.includes('tags'));
  assert.ok(chips().find(x=>x.props.label==='categories disabled').props.disabled);
  assert.ok(chips().every(x=>!Object.hasOwn(x.props,'count')),'no inventory count props reach shopper options');
  assert.ok(!JSON.stringify(view.toJSON()).includes('98778'),'truncated facet notice does not expose counts');
  const category=()=>chips().find(x=>x.props.label==='categories');
  await act(async()=>category().props.onPress());
  assert.equal(category().props.selected,true);
  const updated={...suppliedFacets,categories:suppliedFacets.categories.map(x=>({...x,count:98799}))};
  await act(async()=>view.update(React.createElement(MarketV2FilterSheet,{...countProps,facets:updated})));
  assert.deepEqual(labels(),firstLabels,'count refresh must not alter option labels');
  assert.equal(category().props.selected,true);
  assert.ok(chips().every(x=>!Object.hasOwn(x.props,'count')));
  await act(async()=>view.unmount());
  // Legacy JS props must not reintroduce numeric inventory in shared chips.
  await act(async()=>{view=create(React.createElement(FilterChip,{label:'Women',count:98799,onPress(){}}));});
  assert.equal(view.root.findByType('Pressable').props.accessibilityLabel,'Women');
  assert.ok(!JSON.stringify(view.toJSON()).includes('98799'));
  await act(async()=>view.unmount());

  let applied=[],closed=0,searches=0;
  const makeProps=()=>({visible:true,filters:{audience:['MEN']},sort:null,sortMenu:[],defaultSort:null,facets:null,facetsLoading:false,facetsError:null,onClose:()=>closed++,onApply:(f,s)=>applied.push({f,s}),onSearch:()=>searches++});
  await act(async()=>{view=create(React.createElement(MarketV2FilterSheet,makeProps()));});
  const woman=()=>view.root.findAllByType('FilterChip').find(x=>x.props.label===policy.MARKET_V2_AUDIENCE_LABELS.WOMEN);
  assert.ok(woman());await act(async()=>woman().props.onPress());assert.equal(woman().props.selected,true);
  await act(async()=>view.update(React.createElement(MarketV2FilterSheet,makeProps())));
  assert.equal(woman().props.selected,true,'background response does not overwrite user draft');
  const apply=view.root.findAllByType('Button').find(x=>x.props.title==='Show pieces');
  await act(async()=>apply.props.onPress());
  assert.equal(closed,1);assert.equal(applied.length,0,'no filter request during slide');
  const sheet=view.root.findByType('AppBottomSheet');
  assert.equal(sheet.props.slideFromEdge,true);assert.equal(sheet.props.swipeDownFromHeader,true);
  await act(async()=>{sheet.props.onDismiss();sheet.props.onDismiss();});
  assert.equal(applied.length,1);assert.deepEqual(applied[0].f.audience,['MEN','WOMEN']);
  const clear=view.root.findAllByType('Button').find(x=>x.props.title==='Clear all');
  await act(async()=>clear.props.onPress());
  assert.equal(woman().props.selected,false);
  assert.equal(view.root.findAllByType('FilterChip').find(x=>x.props.label===policy.MARKET_V2_AUDIENCE_LABELS.MEN).props.selected,false);
  await act(async()=>view.root.findAllByType('Button').find(x=>x.props.title==='Show pieces').props.onPress());
  await act(async()=>sheet.props.onDismiss());
  assert.equal(applied.length,2);
  assert.equal(applied[1].f.audience,undefined);
  const search=view.root.findAllByType('Button').find(x=>x.props.title==='Search the Market');
  await act(async()=>search.props.onPress());assert.equal(searches,0);
  await act(async()=>sheet.props.onDismiss());assert.equal(searches,1);
  await act(async()=>view.unmount());
  let parentRenders=0;
  const hostRef=React.createRef();
  const hostProps=makeProps();delete hostProps.visible;delete hostProps.onClose;
  const Parent=()=>{parentRenders++;return React.createElement(MarketV2FilterHost,{...hostProps,ref:hostRef});};
  await act(async()=>{view=create(React.createElement(Parent));});
  assert.equal(view.root.findAllByType('AppBottomSheet').length,0);
  await act(async()=>hostRef.current.open());
  assert.equal(parentRenders,1,'opening filters does not render the feed parent again');
  const hosted=view.root.findByType('AppBottomSheet');
  assert.equal(hosted.props.visible,true);
  await act(async()=>hosted.props.onClose());
  assert.equal(view.root.findByType('AppBottomSheet').props.visible,false);
  assert.equal(parentRenders,1);
  await act(async()=>view.unmount());
  const home=fs.readFileSync(path.join(root,'src/features/market/v2/components/MarketV2HomeScreen.tsx'),'utf8');
  assert.match(home,/activeRequest.current\?\.key===key\)return activeRequest.current.promise/);
  assert.match(home,/limit: MARKET_V2_HOME_PREVIEW_LIMIT/);
  assert.match(home,/if\(focusedRef.current && AppState.currentState==='active'/);
  assert.match(home,/!backgroundFailure && \(sectionsState.error \|\| listState.error\)/);
  console.log('Market home: 1–3 real preview items, one-row real categories + honest facet supplements, solid selected chips, stable filter drafts, post-dismiss apply/search, bounded background retry and dedupe passed.');
}
run().catch(err=>{console.error(err);process.exitCode=1});
