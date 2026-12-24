const assert=require('node:assert/strict');
const path=require('node:path');
const React=require('react');
const {act,create}=require('react-test-renderer');
const {createScriptRequire}=require('./helpers/mobile-script-require');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
const fixture=(id,name,categoryName,price,stock,extra={})=>({
  id,brandId:'fixture-brand',publicationStatus:'PUBLISHED',name,categoryName,price,stock,
  variants:[],sizes:['M'],colors:['Indigo'],currency:'NGN',createdAt:'2026-01-01',...extra,
});
const products=[
 fixture('a','Indigo Midi','Midi dress',800,2,{createdAt:'2026-01-02'}),
 fixture('b','Teal Two-piece','Two-piece',500,4,{createdAt:'2026-01-03',sizes:['S'],colors:['Teal'],compareAtPrice:700,customOrderEnabled:true}),
 fixture('c','Ivory Shirt','Shirt',300,0,{customOrderEnabled:true}),
 fixture('d','Casual Gown','Evening gown',920,5),
 fixture('e','Knee Skirt','Skirt',670,3),
 fixture('f','Classic Jacket','Jacket',760,4),
 fixture('g','Long Trousers','Trousers',200,2),
];
let queryConfig,wishlistReads=0,cartReads=0,customReads=0,productReads=0,writes=0;
const host=name=>name;
const flatten=value=>typeof value==='function'?flatten(value({pressed:false})):Array.isArray(value)?Object.assign({},...value.filter(Boolean).map(flatten)):(value??{});
const native={
 View:host('View'),Pressable:host('Pressable'),ScrollView:host('ScrollView'),RefreshControl:host('RefreshControl'),
 StyleSheet:{create:value=>value,hairlineWidth:1,flatten},
 FlatList:({ListHeaderComponent,renderItem,data,...props})=>React.createElement('List',{...props,data},ListHeaderComponent,data.map((item,index)=>React.createElement(React.Fragment,{key:item.id},renderItem({item,index})))),
};
const api={
 getBrandProducts:async()=>{productReads++;return products;},
 getWishlist:async()=>{wishlistReads++;return {items:[{productId:'b'}]}},
 getCart:async()=>{cartReads++;return {items:[{productId:'b',id:'fixture-cart'}]}},
 listCustomBag:async()=>{customReads++;return {items:[]}},
 addToWishlist:async()=>{writes++;},removeFromWishlist:async()=>{writes++;},
};
const mocks={
 react:React,'react-native':native,
 'expo-router':{router:{}},
 '@/src/utils/mobileNavigation':{drillDownPush:()=>{throw Error('Unexpected navigation');}},
 '@tanstack/react-query':{useQuery:config=>{queryConfig=config;return {data:products,isPending:false,error:null,refetch:async()=>{}}}},
 '@/src/theme/ThemeProvider':{useTheme:()=>({scheme:'light',theme:{colors:{primary:'#c0f',border:'#ddd',surfaceAlt:'#eee',primarySoft:'#faf',primaryDark:'#a0a'}}})},
 '@/src/auth/AuthContext':{useAuth:()=>({status:'authenticated',user:{id:'fixture-buyer'}})},
 '@/src/hooks/useAuthAction':{useAuthAction:()=>()=>{throw Error('Unexpected mutation');}},
 '@/src/toast/ToastContext':{useToast:()=>({info(){},success(){},error(){}})},
 '@/src/api/StoreApi':{MobileStoreApi:api},
 '@/components/ui/AppLoader':{LoaderBlock:host('Loader')},
 '@/components/icons/AruIcon':{AruIcon:host('Icon')},
 '@/components/ui/AppText':{AppText:host('Text')},
 '@/components/ui/Chip':{Chip:host('Chip')},
 '@/src/utils/catalogOwnerCardPresentation':{getOwnerCatalogAvailabilityLabel:()=> 'available'},
 '@/components/commerce/UnifiedProductCard':{UnifiedProductCard:host('ProductCard')},
 '@/components/ui/Skeleton':{SkeletonProductCard:host('Skeleton')},
 '@/components/catalog/InlineCardGrid':{InlineCardGrid:({items,renderCard,gridCardWidth,...props})=>React.createElement('Grid',{...props,items},items.map(item=>React.createElement(React.Fragment,{key:item.id},renderCard(item,gridCardWidth))))},
 '@/components/ui/AppBottomSheet':{AppBottomSheet:({visible,children,footer,...props})=>visible?React.createElement('Sheet',props,children,footer):null},
 '@/components/ui/Button':{Button:host('Button')},
 '@/components/ui/BagPulseIcon':{BagPulseIcon:host('BagPulseIcon')},
 '@/components/ui/Input':{Input:host('Input')},
 '@/components/ui/StableImage':{StableImage:host('StableImage')},
 '@/src/hooks/useResolvedImageUri':{useResolvedImageUri:()=>null},
 '@/src/hooks/useProductBagging':{useProductBagging:()=>({loadingByProductId:{},getPulseStatus:()=> 'not_bagged',bagProduct:async()=>{writes++;},beginCustomFlow:async()=>{writes++;}})},
 '@/src/constants/bagging':{BAG_IT_LABEL:'Bag it'},
 '@/src/system/AndroidSystemBars':{useAndroidOverlaySystemBars:()=>{}},
 '@/src/system/ScreenChrome':{useScreenChrome:()=>({standardScreenBottomPadding:60})},
 '@/src/query/queryClient':{WIEZ_QUERY_STALE_TIME_MS:1000},
 '@/src/query/queryKeys':{queryKeys:{store:{brandProducts:(...args)=>args}}},
 '@/src/query/warmReadPolicy':{isSessionReadDenied:()=>false,warmReadDisposition:()=> 'ready'},
 '@/src/features/feed/utils/feedDiagnostics':{brandShopDevLog:()=>{}},
 '@/src/utils/money':{DEFAULT_CURRENCY:'NGN',formatMoneyOr:v=>String(v)},
};
const scriptRequire=createScriptRequire({repoRoot:root,mocks});
const {BrandShopTab}=scriptRequire('@/components/catalog/BrandShopTab');
const mount=async props=>{let screen;await act(async()=>{screen=create(React.createElement(BrandShopTab,{brandId:'fixture-brand',containerWidth:320,...props}));});return screen;};
const sheets=screen=>screen.root.findAllByType('Sheet');
const filter=screen=>screen.root.findByProps({testID:'brand-shop-filter-trigger'});
const rail=screen=>screen.root.findByProps({testID:'brand-shop-category-strip'});
const cards=screen=>screen.root.findAllByType('ProductCard').map(card=>card.props.title);
const chip=(screen,label)=>screen.root.findAllByType('Chip').find(c=>c.props.label===label);
const input=(screen,label)=>screen.root.findAllByType('Input').find(c=>c.props.label===label);
const press=async node=>act(async()=>node.props.onPress());
const change=async (node,value)=>act(async()=>node.props.onChangeText(value));
const category=(screen,label)=>rail(screen).findAllByType('Pressable').find(p=>p.findAllByType('Text').some(t=>t.props.children===label));
async function main(){
 for(const isOwner of [false,true]){
  for(const width of [320,360,390,440]){
   const screen=await mount({isOwner,containerWidth:width,scrollEnabled:false});
   assert.equal(sheets(screen).length,0);
   assert.equal(screen.root.findAllByType('Input').length,0,'search is not above product cards');
   assert.equal(cards(screen).length,products.length);
   const trigger=filter(screen),strip=rail(screen);
   assert.equal(trigger.parent,strip.parent,'bare icon and horizontally scrolling categories share one row');
   const iconStyle=flatten(trigger.props.style);
   assert.equal(iconStyle.width,48); assert.equal(iconStyle.height,48);
   assert.equal(iconStyle.backgroundColor,undefined);assert.equal(iconStyle.borderWidth,undefined);
   assert.equal(iconStyle.flexShrink,0);assert.equal(flatten(strip.props.style).flex,1);
   assert.equal(strip.props.horizontal,true);
   assert.equal(strip.findAllByType('Pressable').length,8,'all categories stay reachable, including beyond first five');
   assert.equal(strip.findAllByType('Text').every(t=>t.props.numberOfLines===undefined),true);
   assert.equal(flatten(category(screen,'All').props.style).minHeight,44);
   assert.equal(flatten(category(screen,'All').props.style).minWidth,44);
   await press(category(screen,'Trousers'));assert.deepEqual(cards(screen),['Long Trousers']);
   await press(category(screen,'Two-piece'));assert.deepEqual(cards(screen),['Teal Two-piece']);
   await press(filter(screen));assert.equal(sheets(screen).length,1);
   const sheet=sheets(screen)[0];assert.equal(sheet.props.title,'Search, sort and filter');assert.equal(sheet.props.placement,'bottom');
   assert.equal(screen.root.findAllByType('Input').filter(n=>n.props.label==='Search products or categories').length,1);
   assert.equal(Boolean(chip(screen,'In bag')),!isOwner);assert.equal(Boolean(chip(screen,'Wishlist')),!isOwner);
   await press(screen.root.findAllByType('Button').find(b=>b.props.title==='Clear all filters'));
   assert.equal(cards(screen).length,products.length);
   await press(chip(screen,'Price ↑'));assert.equal(cards(screen)[0],'Long Trousers');
   await change(input(screen,'Search products or categories'),'Teal');assert.deepEqual(cards(screen),['Teal Two-piece']);
   await act(async()=>sheets(screen)[0].props.onClose()); // same dismiss callback used by shared swipe gesture
   assert.equal(sheets(screen).length,0);assert.deepEqual(cards(screen),['Teal Two-piece']);
   assert.match(filter(screen).props.accessibilityLabel,/2 active/);
   await press(filter(screen));assert.equal(input(screen,'Search products or categories').props.value,'Teal');
   assert.equal(chip(screen,'Price ↑').props.selected,true);
   await press(screen.root.findAllByType('Button').find(b=>b.props.title==='Clear all filters'));
   await change(input(screen,'Minimum price'),'4x0');assert.equal(input(screen,'Minimum price').props.value,'40');
   await change(input(screen,'Maximum price'),'600');assert.equal(cards(screen).includes('Indigo Midi'),false);
   await press(chip(screen,'S'));await press(chip(screen,'Teal'));await press(chip(screen,'On sale'));
   assert.deepEqual(cards(screen),['Teal Two-piece']);
   await act(async()=>sheets(screen)[0].props.onDone());assert.equal(sheets(screen).length,0);
   await act(async()=>screen.unmount());
  }
 }
 const visitor=await mount({isOwner:false,scrollEnabled:true});await press(filter(visitor));await press(chip(visitor,'In bag'));
 assert.deepEqual(cards(visitor),['Teal Two-piece']);
 await press(chip(visitor,'Wishlist'));assert.deepEqual(cards(visitor),['Teal Two-piece']);
 await press(screenButton(visitor,'Clear all filters'));await press(chip(visitor,'In stock'));assert.equal(cards(visitor).includes('Ivory Shirt'),false);
 assert.equal(visitor.root.findByType('List').props.numColumns,2);
 assert.equal(queryConfig.queryKey[1].limit,80);assert.equal(queryConfig.queryKey[1].publicationStatus,'PUBLISHED');
 const readProducts=await queryConfig.queryFn();assert.equal(readProducts.length,products.length);assert.equal(productReads,1);
 await act(async()=>visitor.unmount());
 assert.ok(wishlistReads>0&&cartReads>0&&customReads>0);assert.equal(writes,0);
 console.log('Mounted Native Brand Shop: owner + visitor, four widths, one sheet, all categories, state and swipe-close callback, pagination and zero writes passed.');
}
function screenButton(screen,title){return screen.root.findAllByType('Button').find(b=>b.props.title===title);}
main().catch(error=>{console.error(error);process.exitCode=1;});
