import React,{useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Pressable,StyleSheet,View} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {BrandShopTab} from '@/components/catalog/BrandShopTab';
import {CollectionsGrid} from '@/components/catalog/CollectionsGrid';
import {AppText} from '@/components/ui/AppText';
import {Button} from '@/components/ui/Button';
import {brandApi,type CollectionDto} from '@/src/api/BrandApi';
import {getApiEnvironmentKey} from '@/src/api/httpClient';
import {getMediaSessionEpoch,subscribeMediaSession} from '@/src/utils/mediaUrlSession';
import {useTheme} from '@/src/theme/ThemeProvider';
import {WIEZ_QUERY_STALE_TIME_MS} from '@/src/query/queryClient';
import {isSessionReadDenied} from '@/src/query/warmReadPolicy';
import {isPublicVisitorStoreCollection} from '@/src/features/market/visitorShopCollections';
import {drillDownPush} from '@/src/utils/mobileNavigation';

type Props={brandId:string;viewerScope:string;containerWidth:number;initialProductId?:string|null;enabled:boolean;islandEndInset?:number};
export const visitorShopCollectionsKey=(brandId:string,scope:string)=>['brand','visitorShopStoreCollections',brandId,scope] as const;

function VisitorShopPane({brandId,viewerScope,containerWidth,initialProductId,enabled,islandEndInset}:Props){
  const {theme}=useTheme();
  const [active,setActive]=useState<'Products'|'Collections'>('Products');
  const [hasCollections,setHasCollections]=useState(false);
  useEffect(()=>{if(initialProductId)setActive('Products')},[initialProductId]);
  const collections=useQuery({
    queryKey:visitorShopCollectionsKey(brandId,viewerScope),
    queryFn:({signal})=>brandApi.getVisitorShopCollections(brandId,signal),
    enabled:enabled&&active==='Collections',
    staleTime:WIEZ_QUERY_STALE_TIME_MS,
  });
  const denied=isSessionReadDenied(collections.error);
  const rows=denied?[]:(collections.data??[]).filter(row=>isPublicVisitorStoreCollection(row,brandId));
  const authority=useRef<{enabled:boolean;active:string;denied:boolean;rows:CollectionDto[];epoch:number;environment:string}|null>(null);
  useLayoutEffect(()=>{
    authority.current={enabled,active,denied,rows,epoch:getMediaSessionEpoch(),environment:getApiEnvironmentKey()};
    return ()=>{authority.current=null};
  },[enabled,active,denied,rows]);
  const choose=(tab:'Products'|'Collections')=>{
    if(!authority.current?.enabled)return;
    if(tab==='Collections')setHasCollections(true);
    setActive(tab);
  };
  const open=(row:CollectionDto)=>{
    const scope=authority.current;
    if(!scope||!scope.enabled||scope.active!=='Collections'||scope.denied||!scope.rows.includes(row)||
      scope.epoch!==getMediaSessionEpoch()||scope.environment!==getApiEnvironmentKey()||
      !isPublicVisitorStoreCollection(row,brandId))return;
    drillDownPush({pathname:'/collection-viewer',params:{collectionId:row.id}} as any);
  };
  return <View>
    <View style={[styles.tabs,{borderBottomColor:theme.colors.border}]}>
      {(['Products','Collections'] as const).map(tab=><Pressable key={tab}
        testID={'visitor-shop-tab-'+tab.toLowerCase()} accessibilityRole="tab"
        accessibilityState={{selected:active===tab,disabled:!enabled}}
        disabled={!enabled} onPress={()=>choose(tab)}
        style={[styles.tab,{borderBottomColor:active===tab?theme.colors.text:'transparent'}]}>
        <AppText variant={active===tab?'bodyBold':'body'}>{tab}</AppText>
      </Pressable>)}
    </View>
    {/* Keep the exact scoped pane mounted so filtered rows, inline scroll and
        selection survive switching. Hidden content receives no touches/focus. */}
    <View testID="visitor-shop-products" style={active==='Products'?undefined:styles.hidden}
      pointerEvents={active==='Products'&&enabled?'auto':'none'} importantForAccessibility={active==='Products'&&enabled?'auto':'no-hide-descendants'}>
      <BrandShopTab brandId={brandId} isOwner={false} containerWidth={containerWidth} initialProductId={initialProductId}
        enabled={enabled&&active==='Products'}/>
    </View>
    {hasCollections?<View testID="visitor-shop-collections" style={active==='Collections'?undefined:styles.hidden}
      pointerEvents={active==='Collections'&&enabled?'auto':'none'} importantForAccessibility={active==='Collections'&&enabled?'auto':'no-hide-descendants'}>
      <CollectionsGrid collections={rows} isOwner={false} impliedStatus="PUBLISHED" islandEndInset={islandEndInset}
        isLoading={enabled&&active==='Collections'&&collections.isPending&&!denied}
        onCollectionPress={open} renderKey={viewerScope+':visitor-shop-collections'}
        emptyComponent={<View style={styles.empty}>
          <AppText variant="body" tone="muted">{collections.isError?'Could not load collections.':'No published collections available.'}</AppText>
          {collections.isError?<Button title="Retry" onPress={()=>void collections.refetch()} disabled={!enabled||active!=='Collections'}/>:null}
        </View>}/>
    </View>:null}
  </View>;
}
export function VisitorShopTabs(props:Props){
  const epoch=useSyncExternalStore(subscribeMediaSession,getMediaSessionEpoch,getMediaSessionEpoch);
  const scope=JSON.stringify([props.viewerScope,getApiEnvironmentKey(),epoch,props.brandId]);
  return <VisitorShopPane key={scope} {...props} viewerScope={scope}/>;
}
const styles=StyleSheet.create({
  hidden:{display:'none'},
  tabs:{flexDirection:'row',borderBottomWidth:2,marginHorizontal:16},
  tab:{flex:1,minHeight:48,borderBottomWidth:3,justifyContent:'center',alignItems:'center',paddingHorizontal:6,paddingVertical:8},
  empty:{padding:16,gap:12},
});
