const assert=require('node:assert/strict');
const path=require('node:path');
const React=require('react'),{create,act}=require('react-test-renderer');
const {createScriptRequire}=require('./helpers/mobile-script-require');
global.IS_REACT_ACT_ENVIRONMENT=true;
const host=name=>props=>React.createElement(name,props,props.children);
const calls=[];let user={id:'visitor'},authStatus='authenticated',scheme='light',saved=false;
const status={collection:{id:'fixture-collection',title:'Editorial collection',description:'Genuine collection description',brandId:'brand-1',brandName:'Fixture Atelier',productCount:2,priceRange:{min:100,max:200,currency:'NGN'}},summary:{eligibleCount:1,blockedCount:1,alreadyInBagCount:0,currency:'NGN',staleFittingsCount:0},featureFlags:{collectionReviewsEnabled:true},products:[{productId:'product-1',name:'Fixture garment',price:100,currency:'NGN',canBag:true,inBag:false,sourceStatus:{userState:{isOwner:false}},availableSizes:[],availableColors:[]}]};
const toast={info(){},success(){},error(){}};const noOp=async()=>{};const colors={bg:'#fff',border:'#bbb',surface:'#fff',surfaceAlt:'#eee',bottomSheetSurface:'#fff'};
const fixture=createScriptRequire({repoRoot:path.resolve(__dirname,'..'),mocks:{
react:React,'react-native':{View:'View',Pressable:'Pressable',ScrollView:'ScrollView',Modal:({visible,children,...props})=>React.createElement('Modal',{visible,...props},visible?children:null),StyleSheet:{create:x=>x,hairlineWidth:1,absoluteFill:{}},Share:{share:async x=>{calls.push(['share',x])}},FlatList:({data,renderItem,keyExtractor,ListHeaderComponent,ListFooterComponent,...props})=>React.createElement('FlatList',props,ListHeaderComponent,...data.map((item,index)=>React.createElement(React.Fragment,{key:keyExtractor(item,index)},renderItem({item,index}))),ListFooterComponent)},
'expo-router':{router:{}},'expo-status-bar':{StatusBar:'StatusBar'},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},
'@/components/ui/AppText':{AppText:host('AppText')},'@/components/ui/InlineNavLink':{BackLink:'BackLink'},'@/components/ui/Button':{Button:'Button'},'@/components/ui/StableImage':{StableImage:'StableImage'},'@/components/catalog/CollectionCommentsSheet':{__esModule:true,default:'CollectionCommentsSheet'},
'@/src/api/StoreApi':{MobileStoreApi:{getCollectionBagStatus:async id=>{assert.equal(id,'fixture-collection');return status},bagCollectionAll:()=>assert.fail('unexpected Bag all'),bagCollectionSelected:()=>assert.fail('unexpected Bag selected')}},
'@/src/api/SavedItemsApi':{SavedItemsApi:{checkBatch:async()=>({'fixture-collection':saved}),saveCatalogTarget:async x=>{calls.push(['clip',x]);saved=true},unsaveCatalogTarget:async x=>{calls.push(['unclip',x]);saved=false}}},
'@/src/auth/AuthContext':{useAuth:()=>({status:authStatus,user})},'@/src/features/bagging/BagCountContext':{useBagCount:()=>({refreshGlobalBagCount:noOp})},'@/src/features/bagging/useMobileBagging':{useMobileBagging:()=>({bagProduct:noOp})},'@/src/hooks/useResolvedImageUri':{useResolvedImageUri:()=>null},'@/components/icons/AruIcon':{AruIcon:'AruIcon'},'@/src/styles/tokens':{tokens:{spacing:{xs:4,sm:8,md:12,lg:16,xl:24},radius:{md:8,lg:12,xl:16,full:999}}},
'@/src/system/ScreenChrome':{useScreenChrome:()=>({insets:{top:24},standardScreenBottomPadding:10})},'@/src/theme/ThemeProvider':{useTheme:()=>({theme:{colors},scheme})},'@/src/toast/ToastContext':{useToast:()=>toast},'@/src/features/bagging/useShopperOnlyAction':{useShopperOnlyAction:()=>({refuseIfBrand:()=>false})},'@/src/features/feed/utils/feedDiagnostics':{isWiezDebugEnabled:()=>false},'@/src/utils/mobileNavigation':{backOrNavigate:x=>calls.push(['back',x]),drillDownPush:x=>calls.push(['route',x])},'@/src/utils/navPerf':{navPerf:{screenMounted(){},shellVisible(){},firstVisibleUi(){},dataReady(){}}},'./MobileMarketSuggestionBlocks':{__esModule:true,default:'Suggestions'},'@/src/utils/money':{formatMoney:x=>`₦${x}`},'@/src/features/messaging/contentReference':{contentReferenceToParams:()=>({})},'@/components/ui/MuseLoader':{MuseLoader:'MuseLoader'},
}});
const {CollectionCommerceViewer:Viewer}=fixture('@/src/features/market/components/CollectionCommerceViewer');
(async()=>{
 for(const mode of ['light','dark']){scheme=mode;saved=false;calls.length=0;let tree;
  await act(async()=>{tree=create(React.createElement(Viewer,{collectionId:'fixture-collection',fallbackHref:'/brand-catalog/brand-1'}))});
  const byLabel=label=>tree.root.findAll(x=>x.type==='Pressable'&&x.props.accessibilityLabel===label)[0];
  const texts=()=>tree.root.findAllByType('AppText').map(x=>x.props.children);
  assert(texts().includes('Editorial collection'));assert(texts().includes('Genuine collection description'));
  assert(!texts().includes('Fixture Atelier'));assert(!texts().some(s=>String(s).includes('backend feature flag')));assert(!texts().some(s=>String(s).includes('need attention')));
  for(const label of ['Ready','Blocked','In bag'])assert(texts().includes(label));
  const back=byLabel('Back');assert(back);assert.equal(back.props.accessibilityRole,'link');assert.equal(back.props.style({pressed:false})[0].width,48);assert(!('borderWidth' in back.props.style({pressed:false})[0]));assert(!('backgroundColor' in back.props.style({pressed:false})[0]));assert.equal(back.findByType('AppText').props.children,'👈');
  assert.equal(byLabel('Share'),undefined);assert.equal(byLabel('Clip'),undefined);
  await act(async()=>byLabel('Collection actions').props.onPress());assert(byLabel('Share'));assert(byLabel('Clip'));assert.equal(calls.length,0);
  await act(async()=>tree.root.findByType('Modal').props.onRequestClose());assert(!byLabel('Share'));assert.equal(calls.length,0);
  await act(async()=>byLabel('Collection actions').props.onPress());await act(async()=>byLabel('Share').props.onPress());assert.equal(calls[0][0],'share');assert.equal(calls[0][1].title,'Editorial collection');assert(!byLabel('Share'));
  await act(async()=>byLabel('Collection actions').props.onPress());await act(async()=>byLabel('Clip').props.onPress());assert.equal(calls[1][0],'clip');assert.equal(calls[1][1].collectionId,'fixture-collection');assert.equal(calls[1][1].targetType,'COLLECTION');
  await act(async()=>byLabel('Collection actions').props.onPress());assert(byLabel('Unclip'));await act(async()=>byLabel('Unclip').props.onPress());assert.equal(calls[2][0],'unclip');
  await act(async()=>byLabel('Open Fixture garment').props.onPress());assert.equal(calls[3][1].pathname,'/products/[productId]');assert.equal(calls[3][1].params.returnTo,'/collection-viewer?collectionId=fixture-collection');
  await act(async()=>back.props.onPress());assert.deepEqual(calls[4],['back','/brand-catalog/brand-1']);
  assert(tree.root.findAllByType('Button').some(x=>x.props.title==='Bag All'));assert(tree.root.findAllByType('Button').some(x=>x.props.title==='Bag selected'));
  await act(async()=>tree.unmount());
 }
 console.log('Expanded collection mounted light/dark compact metadata, bare Back, menu dismiss/Share/Clip/Unclip, exact product origin and unchanged Bag actions passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
