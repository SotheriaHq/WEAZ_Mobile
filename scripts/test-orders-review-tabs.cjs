// Mounted Orders state with mocked transport and Yoga geometry for real order rows.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const React = require('react');
const renderer = require('react-test-renderer');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
global.IS_REACT_ACT_ENVIRONMENT = true;
const flatten = value => typeof value === 'function' ? flatten(value({ pressed: false })) : Array.isArray(value)
  ? Object.assign({}, ...value.filter(Boolean).map(flatten)) : (value || {});
const modules = new Map();
let params = {}, routes = [], scale = 1;
let viewer = 'buyer-fixture', failed = false, reads = 0, skips = [], submits = [], orderRefreshes = 0;
let prompts = Array.from({length: 80}, (_,i) => ({id:'prompt-'+i,targetType:'PRODUCT',orderId:'order-'+i,status:'SHOWN'}));
const orderRows = [{id:'one',kind:'STANDARD',title:'Long garment title',brandName:'Fixture atelier',status:'DELIVERED',paymentStatus:'PAID',createdAt:'2026-01-01',amount:100000,currency:'NGN',itemCount:2},{id:'two',kind:'CUSTOM',title:'Custom garment',brandName:'Fixture atelier',status:'PROCESSING',paymentStatus:'PAID',createdAt:'2026-01-02',amount:999999.99,currency:'NGN',itemCount:3}];
orderRows.push(...[3,4,5].map(i=>({...orderRows[0],id:'standard-'+i})));
const toast = {success:()=>{},error:()=>{}};
const refetch = () => {orderRefreshes++;};
const list = ({ListHeaderComponent,ListEmptyComponent,renderItem,refreshControl,...props}) => React.createElement('List',{...props,onRefresh:refreshControl?.props.onRefresh},ListHeaderComponent,props.data.length ? props.data.slice(0,props.initialNumToRender||10).map((item,index)=>React.createElement(React.Fragment,{key:item.id},renderItem({item,index}))) : ListEmptyComponent);
let scheme = 'dark';
const native = {
  View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView', FlatList:list, RefreshControl:'RefreshControl',
  StyleSheet: { create: value => value, flatten, absoluteFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } },
  Easing: { quad: value => value, out: value => value },
  Animated: {
    View: 'View', Value: class { constructor(value) { this.value = value; } },
    timing: () => ({}), parallel: () => ({ start() {} }),
  },
};
function load(file) {
  file = path.resolve(file);
  if (modules.has(file)) return modules.get(file);
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021,
      jsx: ts.JsxEmit.React, esModuleInterop: true },
    fileName: file,
  }).outputText;
  const module = { exports: {} };
  modules.set(file, module.exports);
  const localRequire = name => {
    if (name === 'react') return React;
    if (name === 'react-native') return native;
    if (name === 'react-native-reanimated') return {__esModule:true,default:{View:'AnimatedView',Text:'AnimatedText'},useAnimatedStyle:fn=>fn(),useSharedValue:value=>React.useRef({value}).current,withTiming:value=>value,interpolate:()=>0,Easing:{out:fn=>fn,cubic:value=>value},Extrapolation:{CLAMP:'clamp'}};
    if (name === '@/components/ui/QuickPressable') return {QuickPressable:'TabPressable'};
    if (name === 'expo-router') return { useLocalSearchParams: () => params };
    if (name === 'react-native-safe-area-context') return { SafeAreaView: 'View', useSafeAreaInsets: () => ({ top: 24, bottom: 24 }) };
    if (name === '@/src/utils/mobileNavigation') return {drillDownPush: route=>routes.push(route),topLevelNavigate: route=>routes.push(route)};
    if (name === '@/src/api/BuyerOrdersApi') return { BuyerOrdersApi: {list:async()=>orderRows,getById:async()=>null} };
    if (name === '@/src/api/ReviewApi') return { default: {listReviewPrompts:async()=>{reads++;if(failed)throw Error('unavailable');return prompts.slice();},skipReviewPrompt:async id=>{skips.push(id);prompts=prompts.filter(p=>p.id!==id);},submitReview:async payload=>{submits.push(payload.promptId);prompts=prompts.filter(p=>p.id!==payload.promptId);return {status:'APPROVED'};}},__esModule:true};
    if (name === '@/src/auth/AuthContext') return { useAuth: () => ({status:'authenticated',user:{id:viewer}}) };
    if (name === '@/src/toast/ToastContext') return { useToast: () => toast };
    if (name === '@/src/cache') return {useCachedQuery:()=>({data:orderRows,refetch,isRefreshing:false,isLoading:false}),cachePolicies:{}};
    if (name === '@/src/query/queryClient') return {queryClient:{setQueryData(){}}};
    if (name === '@/src/query/queryKeys') return {queryKeys:{orders:{list:id=>['orders',id],detail:id=>['order',id]}}};
    if (name === '@/src/features/orders/orderRevision') return {subscribeOrderChanges:()=>()=>{},applyOrderSummaryUpdate:rows=>rows};
    if (name === '@/src/features/orders/useOrderQueueRefresh') return {useOrderQueueRefresh:()=>{}};
    if (name === '@/src/prefetch/navPrefetch') return {prefetchQuery:()=>{},prefetchDetailOnPress:()=>{}};
    if (name === '@/components/orders/OrderScheduleBadge') return {OrderScheduleBadge:()=>null,formatOrderCountdown:()=>null};
    if (name === './OrderQueueBadge') return {OrderQueueBadge:()=>null};
    if (name === '@/src/features/orders/buyerCustomLifecycle') return {buyerCustomLifecycle:()=>null};
    if (name === '@/src/utils/money') return {formatMoney:(amount,currency)=>currency+' '+amount.toLocaleString('en-NG')};
    if (name === '@/components/ui/StableImage') return {StableImage:()=>null};
    if (name === '@/components/ui/SegmentedTabs') return {SegmentedTabs:'Tabs'};
    if (name === '@/components/ui/Header') return {Header:({title,subtitle})=>React.createElement('Header',{title,subtitle})};
    if (name === '@/components/ui/AppBackButton') return {AppBackButton:'AppBackButton'};
    if (name === '@/components/ui/Input') return {Input:'Input'};
    if (name === '@/components/ui/Card') return {Card:({children,style})=>React.createElement('View',{style},children)};
    if (name === '@/components/ui/ScreenState') return {ScreenState:'ScreenState',ErrorScreenState:'ErrorScreenState'};
    if (name === '@/components/ui/Skeleton') return {Skeleton:'Skeleton'};
    if (name === '@/components/icons/AruIcon') return {AruIcon:'Icon'};
    if (name === '@/components/reviews/ReviewFormSheet') return {default:'ReviewFormSheet',__esModule:true};
    if (name === '@/components/ui/Button') return {Button:'Button'};
    if (name === 'expo-linear-gradient') return { LinearGradient: 'View' };
    if (name === '@/components/ui/AppText') return {
      AppText: props => React.createElement('Text', props, props.children),
    };
    if (name === '@/components/ui/WiezLiquidGlass') return {
      WiezLiquidGlass: props => React.createElement('View', {...props, testID: 'optical-glass'}),
    };
    if (name === '@/components/ui/MuseLoader') return {
      MuseLoader: ({ size }) => React.createElement('View', { style: { width: size, height: size } }),
    };
    if (name === '@/src/theme/ThemeProvider') return {
      useTheme: () => ({ theme: tokens.themes[scheme], scheme }),
    };
    const base = name.startsWith('@/') ? path.join(root, name.slice(2)) : path.resolve(path.dirname(file), name);
    for (const suffix of ['.ts', '.tsx', '/index.ts']) {
      if (fs.existsSync(base + suffix)) return load(base + suffix);
    }
    throw new Error(`Unexpected import: ${name}`);
  };
  new Function('module', 'exports', 'require', source)(module, module.exports, localRequire);
  return module.exports;
}
const { tokens } = load(path.join(root, 'src/styles/tokens.ts'));
const Screen=load(path.join(root,'app/orders/index.tsx')).default;
const Row=load(path.join(root,'components/orders/OrderListRow.tsx')).OrderListRow;
const SharedTabs=load(path.join(root,'components/catalog/Tabs.tsx')).Tabs;
const text = node=>JSON.stringify(node.toJSON(),(key,value)=>key==='_owner'?undefined:value);
async function main() {
  let screen;
  await renderer.act(async()=>{screen=renderer.create(React.createElement(Screen));});
  const tabs=()=>screen.root.findAllByType('Tabs')[0];
  const listProps=()=>screen.root.findByType('List').props;
  const switchTab=async key=>renderer.act(async()=>tabs().props.onChange(key));
  assert.equal(tabs().props.value,'orders');
  assert.equal(tabs().props.items[1].count,80);
  assert.equal(listProps().data.length,5);
  const rail=()=>screen.root.findByProps({testID:'buyer-order-filter-rail'});
  const railIdentity=rail();
  const shellHeader=screen.root.findByType('Header');
  assert.equal(rail().findAllByType('List').length,0);
  assert.equal(screen.root.findByType('List').findAllByProps({testID:'buyer-order-filter-rail'}).length,0);
  const listIdentity=screen.root.findByType('List');
  const filter=async(label)=>renderer.act(async()=>screen.root.findAllByType('Pressable').find(row=>row.props.accessibilityLabel===label).props.onPress());
  assert.match(text(screen),/Loaded/);
  assert.doesNotMatch(text(screen),/Reviews waiting for you|Write review/);
  await renderer.act(async()=>screen.root.findAllByType('Tabs')[1].props.onChange('CUSTOM'));
  assert.equal(listProps().data.length,1);
  assert.equal(rail(),railIdentity); assert.equal(screen.root.findByType('List'),listIdentity);
  await filter('Cancelled, 0');
  assert.equal(listProps().data.length,0);
  assert.equal(rail(),railIdentity); assert.equal(screen.root.findByType('Header'),shellHeader);
  await filter('Loaded, 1');
  assert.equal(listProps().data.length,1);
  for (const value of ['all','CUSTOM','all','CUSTOM']) await renderer.act(async()=>screen.root.findAllByType('Tabs')[1].props.onChange(value));
  assert.equal(listProps().data.length,1);
  assert.equal(rail(),railIdentity); assert.equal(screen.root.findByType('List'),listIdentity);
  await switchTab('reviews');
  assert.equal(screen.root.findByType('Header'),shellHeader);
  assert.equal(listProps().data.length,80);
  assert.equal(listProps().initialNumToRender,6);
  assert.equal(listProps().windowSize,5);
  assert.equal(screen.root.findAllByType('Button').filter(b=>b.props.title==='Write review').length,6);
  await renderer.act(async()=>screen.root.findAllByType('Button').find(b=>b.props.title==='Write review').props.onPress());
  let sheet=screen.root.findByType('ReviewFormSheet');
  assert.equal(sheet.props.prompt.id,'prompt-0');
  await renderer.act(async()=>sheet.props.onClose());
  assert.equal(screen.root.findByType('ReviewFormSheet').props.visible,false);
  await renderer.act(async()=>screen.root.findAllByType('Button').find(b=>b.props.title==='Skip').props.onPress());
  assert.deepEqual(skips,['prompt-0']);
  assert.equal(tabs().props.items[1].count,79);
  await renderer.act(async()=>screen.root.findAllByType('Button').find(b=>b.props.title==='Write review').props.onPress());
  await renderer.act(async()=>screen.root.findByType('ReviewFormSheet').props.onSubmit({promptId:'prompt-1',rating:5}));
  assert.deepEqual(submits,['prompt-1']);
  assert.equal(tabs().props.items[1].count,78);
  failed=true;
  await renderer.act(async()=>listProps().onRefresh());
  assert.equal(tabs().props.items[1].count,null);
  assert.match(text(screen),/Could not refresh reviews/);
  failed=false;
  await renderer.act(async()=>listProps().onRefresh());
  assert.equal(tabs().props.items[1].count,78);
  await switchTab('orders');
  assert.equal(listProps().data.length,1);
  assert.equal(listProps().data[0].kind,'CUSTOM');
  await renderer.act(async()=>listProps().onRefresh());
  assert.equal(orderRefreshes,1);
  prompts=[];
  viewer='another-fixture';
  await renderer.act(async()=>screen.update(React.createElement(Screen)));
  assert.equal(tabs().props.value,'orders');
  assert.equal(tabs().props.items[1].count,0);
  await switchTab('reviews');
  assert.match(text(screen),/No reviews waiting/);
  await renderer.act(async()=>screen.unmount());
  const { default: Yoga } = process.env.WIEZ_YOGA_MODULE
    ? await import(pathToFileURL(process.env.WIEZ_YOGA_MODULE).href)
    : await import('yoga-layout');
  const measured = new Map();
  function nodeFor(element) {
    const node = Yoga.Node.create();
    const style = flatten(element.props?.style);
    const setters = { width: 'setWidth', height: 'setHeight', minWidth: 'setMinWidth',
      minHeight: 'setMinHeight', maxWidth: 'setMaxWidth', maxHeight: 'setMaxHeight',
      flex: 'setFlex', flexGrow: 'setFlexGrow', flexShrink: 'setFlexShrink', flexBasis: 'setFlexBasis' };
    for (const [key, setter] of Object.entries(setters)) if (style[key] !== undefined) node[setter](style[key]);
    node.setFlexDirection(style.flexDirection === 'row' ? Yoga.FLEX_DIRECTION_ROW : Yoga.FLEX_DIRECTION_COLUMN);
    if (style.flexWrap === 'wrap') node.setFlexWrap(Yoga.WRAP_WRAP);
    if (style.alignSelf === 'flex-start') node.setAlignSelf(Yoga.ALIGN_FLEX_START);
    if (style.alignSelf === 'stretch') node.setAlignSelf(Yoga.ALIGN_STRETCH);
    if (style.alignItems === 'center') node.setAlignItems(Yoga.ALIGN_CENTER);
    if (style.justifyContent === 'center') node.setJustifyContent(Yoga.JUSTIFY_CENTER);
    if (style.gap !== undefined) node.setGap(Yoga.GUTTER_ALL, style.gap);
    for (const [key, edge] of [['paddingHorizontal', Yoga.EDGE_HORIZONTAL], ['paddingVertical', Yoga.EDGE_VERTICAL], ['paddingTop', Yoga.EDGE_TOP], ['paddingBottom', Yoga.EDGE_BOTTOM]]) {
      if (style[key] !== undefined) node.setPadding(edge, style[key]);
    }
    if (style.borderWidth !== undefined) node.setBorder(Yoga.EDGE_ALL, style.borderWidth);
    if (style.marginTop !== undefined) node.setMargin(Yoga.EDGE_TOP, style.marginTop);
    if (style.marginBottom !== undefined) node.setMargin(Yoga.EDGE_BOTTOM, style.marginBottom);
    if (element.props?.testID) measured.set(element.props.testID, node);
    if (element.props?.accessibilityLabel && element.props?.accessibilityRole === 'link') measured.set(element.props.accessibilityLabel, node);
    if (element.type === 'Text') {
      const text = (element.children || []).join('');
      if (['Standard','Custom'].includes(text)) measured.set('kind',node);
      if (element.props.variant==='money') measured.set('money',node);
      node.setMeasureFunc(width => {
        // Deterministic glyph measurement; Yoga computes the surrounding layout.
        const fullWidth = text.length * 8 * scale;
        const limit = Number.isFinite(width) ? Math.max(1, width) : fullWidth;
        const lines = element.props.numberOfLines === 1 ? 1 : Math.max(1, Math.ceil(fullWidth / limit));
        return { width: Math.min(fullWidth, limit), height: lines * 24 * scale };
      });
    } else {
      for (const child of element.children || []) {
        if (typeof child !== 'object' || flatten(child.props?.style).position === 'absolute') continue;
        node.insertChild(nodeFor(child), node.getChildCount());
      }
    }
    return node;
  }


  let rowCases=0;
  for (const width of [280,320,360,414]) for (const fontScale of [1,1.6,2]) for (const order of orderRows) {
    scale=fontScale;
    let row;
    await renderer.act(()=>{row=renderer.create(React.createElement(Row,{order,onPress:()=>{}}));});
    measured.clear();
    const geometry=nodeFor(row.toJSON());
    try {
      geometry.calculateLayout(width,undefined,Yoga.DIRECTION_LTR);
      const kind=measured.get('kind').getComputedLayout();
      const price=measured.get('money').getComputedLayout();
      assert.ok(kind.height<=Math.ceil(24*scale)+2 && kind.width>=(order.kind==='STANDARD'?8:6)*8*scale-2, 'type label should not split: '+JSON.stringify(kind));
      assert.ok(price.width<=width, 'price stays within order row');
      assert.ok(row.root.findAllByType('Text').some(node=>node.props.variant==='money'&&node.props.tone==='itemPrice'));
      rowCases++;
    } finally {geometry.freeRecursive();await renderer.act(()=>row.unmount());}
  }
  const sharedItems = [{key:'all',label:'All'},{key:'unread',label:'Unread'},{key:'orders',label:'Orders'}];
  let shared;
  const TabHarness=()=>{const [selected,setSelected]=React.useState('all');return React.createElement(SharedTabs,{tabs:sharedItems,activeTab:selected,onTabChange:setSelected,scrollable:true,align:'start'});};
  await renderer.act(()=>{shared=renderer.create(React.createElement(TabHarness));});
  const sharedPressables=()=>shared.root.findAllByType('TabPressable');
  const labelMetrics=()=>shared.root.findAllByType('AnimatedText').map(node=>{const {fontWeight,fontFamily}=flatten(node.props.style);return {fontWeight,fontFamily};});
  const baseMetrics=labelMetrics();
  const baseNodes=sharedPressables();
  await renderer.act(()=>sharedPressables().forEach((node,i)=>node.props.onLayout({nativeEvent:{layout:{x:i*100,width:100}}})));
  for(const key of ['unread','orders','all','orders','unread']) {
    await renderer.act(()=>sharedPressables()[sharedItems.findIndex(item=>item.key===key)].props.onPress());
    assert.deepEqual(labelMetrics(),baseMetrics,'selection must not change label geometry/font metrics');
    assert.deepEqual(sharedPressables().map(node=>node.props.accessibilityState.selected),sharedItems.map(item=>item.key===key));
    assert.deepEqual(sharedPressables(),baseNodes);
  }
  await renderer.act(()=>shared.unmount());
  console.log('Native tab shell: mounted 5→1→0, rapid filters, Orders/Reviews return; shared tab label metrics and node identity unchanged on selection.');
  console.log('Order row metadata: '+rowCases+' mounted Yoga layouts, readable type label and bold system-color prices.');
  console.log('Mounted My Orders: 80 pending prompts isolated in Reviews, actual counts, read/skip/submit mock, refresh failure+retry, preserved kind filter, no stale account prompts.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
