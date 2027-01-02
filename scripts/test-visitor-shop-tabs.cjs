const assert=require('node:assert/strict');
const path=require('node:path'),React=require('react'),{act,create}=require('react-test-renderer');
const {createScriptRequire}=require('./helpers/mobile-script-require');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
const native={View:'View',Pressable:'Pressable',StyleSheet:{create:x=>x}};
const listeners=new Set();
let epoch=1,environment='sit',mounts=0,unmounts=0,queryConfig,queryError=null,routes=[];
const publicRow=(id,overrides={})=>({id,ownerId:'brand-1',visibility:'PUBLIC',status:'PUBLISHED',publicationStatus:'PUBLISHED',entityType:'COLLECTION',isAvailableInStore:true,...overrides});
const rows=[publicRow('a',{type:'MALE'}),publicRow('b',{type:'FEMALE'}),publicRow('draft',{status:'DRAFT'}),publicRow('foreign',{ownerId:'brand-2'}),publicRow('missing-public',{visibility:undefined}),publicRow('private',{visibility:'PRIVATE'}),publicRow('deleted',{deletedAt:'deleted'}),publicRow('editorial',{domain:'DESIGN'}),publicRow('source-contradiction',{sourceType:'DESIGN'}),publicRow('type-contradiction',{type:'product'}),publicRow('false',{domain:'STORE',isAvailableInStore:false}),publicRow('string-false',{isAvailableInStore:'false'}),publicRow('owner-contradiction',{owner:{id:'another'}})];
const cachedRows=rows.slice(0,6); // API read boundary separately tested below.
const fixture=createScriptRequire({repoRoot:root,mocks:{
 react:React,'react-native':native,
 '@tanstack/react-query':{useQuery:c=>{queryConfig=c;return {data:cachedRows,isError:Boolean(queryError),error:queryError,isPending:false,refetch:async()=>{}}}},
 '@/components/catalog/BrandShopTab':{BrandShopTab:props=>{React.useEffect(()=>{mounts++;return()=>unmounts++},[]);return React.createElement('ProductPane',props)}},
 '@/components/catalog/CollectionsGrid':{CollectionsGrid:'CollectionsGrid'},'@/components/ui/AppText':{AppText:'Text'},
 '@/components/ui/Button':{Button:'Button'},'@/src/api/BrandApi':{brandApi:{getVisitorShopCollections:async(id)=>{assert.equal(id,'brand-1');return[]}}},
 '@/src/api/httpClient':{getApiEnvironmentKey:()=>environment},'@/src/utils/mediaUrlSession':{getMediaSessionEpoch:()=>epoch,subscribeMediaSession:fn=>{listeners.add(fn);return()=>listeners.delete(fn)}},
 '@/src/theme/ThemeProvider':{useTheme:()=>({theme:{colors:{border:'#eee',primary:'#9333ea',text:'#202020'}}})},
 '@/src/query/queryClient':{WIEZ_QUERY_STALE_TIME_MS:30000},'@/src/query/warmReadPolicy':{isSessionReadDenied:e=>e?.response?.status===403},
 '@/src/utils/mobileNavigation':{drillDownPush:target=>routes.push(target)},
}});
const {VisitorShopTabs}=fixture('@/components/catalog/VisitorShopTabs');
const {readVisitorShopCollections}=fixture('@/src/features/market/visitorShopCollections');
(async()=>{
 let cursors=[],valid=true;
 const result=await readVisitorShopCollections({ownerId:'brand-1',current:()=>valid,read:async(cursor)=>{cursors.push(cursor);return {items:cursor?[rows[0],publicRow('c',{type:'EVERYBODY'})]:rows,hasNextPage:!cursor,endCursor:cursor?null:'next'}},normalize:x=>x});
 assert.deepEqual(Array.from(result,r=>r.id),['a','b','c']);assert.deepEqual(cursors,[null,'next']);
 await assert.rejects(readVisitorShopCollections({ownerId:'brand-1',current:()=>true,normalize:x=>x,read:async()=>({items:[],hasMore:true,nextCursor:'stuck'})}),/did not advance/);
 await assert.rejects(readVisitorShopCollections({ownerId:'brand-1',current:()=>valid,normalize:x=>x,read:async()=>{valid=false;return {items:rows,hasMore:false}}}),/scope changed/);
 let tree;const props={brandId:'brand-1',viewerScope:'guest',containerWidth:320,enabled:true};
 await act(async()=>{tree=create(React.createElement(VisitorShopTabs,props))});
 const tab=name=>tree.root.findByProps({testID:'visitor-shop-tab-'+name});
 assert.equal(queryConfig.enabled,false);assert.equal(tab('products').props.accessibilityState.selected,true);
 assert.equal(tab('products').props.style[0].minHeight,48);assert.equal(tab('products').props.style[1].borderBottomColor,'#202020');assert.equal(mounts,1);
 await act(async()=>tab('collections').props.onPress());
 assert.equal(queryConfig.enabled,true);assert.equal(tab('collections').props.accessibilityState.selected,true);
 assert.equal(tree.root.findByProps({testID:'visitor-shop-products'}).props.pointerEvents,'none');
 assert.equal(tree.root.findByType('ProductPane').props.enabled,false);
 let grid=tree.root.findByType('CollectionsGrid');
 assert.equal(grid.props.isOwner,false);assert.deepEqual(Array.from(grid.props.collections,r=>r.id),['a','b']);
 const old=grid.props.onCollectionPress;
 await act(async()=>old(rows[0]));assert.equal(routes.length,1);assert.equal(routes[0].params.collectionId,'a');
 await act(async()=>tab('products').props.onPress());assert.equal(mounts,1);assert.equal(unmounts,0);await act(async()=>old(rows[0]));assert.equal(routes.length,1,'queued old card cannot route from inactive pane');
 await act(async()=>tab('collections').props.onPress());
 queryError={response:{status:403}};await act(async()=>tree.update(React.createElement(VisitorShopTabs,props)));
 assert.equal(tree.root.findByType('CollectionsGrid').props.collections.length,0);await act(async()=>old(rows[0]));assert.equal(routes.length,1,'queued stale card cannot bypass denial');
 assert.equal(tree.root.findByType('CollectionsGrid').props.isOwner,false);
 queryError=null;await act(async()=>tree.update(React.createElement(VisitorShopTabs,props)));
 assert.equal(tree.root.findByType('CollectionsGrid').props.collections.length,2);
 const previousKey=JSON.stringify(queryConfig.queryKey);
 await act(async()=>{epoch++;for(const notify of listeners)notify()});
 assert.notEqual(JSON.stringify(queryConfig.queryKey),previousKey);assert.equal(mounts,2);assert.equal(unmounts,1);
 assert.equal(tab('products').props.accessibilityState.selected,true);await act(async()=>old(rows[0]));assert.equal(routes.length,1,'old actor scope callback retired');
 await act(async()=>tree.unmount());
 console.log('Visitor Shop mounted tabs, public scope pagination, authorization denial, hidden pane and actor epoch passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
