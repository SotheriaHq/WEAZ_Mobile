const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const Renderer = require('react-test-renderer');
const { act } = React;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname,'..');
let actor='buyer', scope=1, identity='session-one';
let quantity=3, maximum=1, currentOwner='buyer', readFailure=false, delayed=null;
const writes=[], routes=[], notices=[];
let initialized=0;
const cart = () => ({items:quantity===0?[]:[{id:'line',productId:'product',name:currentOwner+' Coat',brandName:'Atelier',thumbnail:null,quantity,maxQuantity:maximum,unitPrice:1000,itemTotal:1000*quantity}],itemCount:quantity?1:0,totalQuantity:quantity,subtotal:1000*quantity,currency:'NGN'});
const storeApi={
  getCart: async config => {
    assert.equal(config._authScope,scope);
    assert.equal(config._securityIdentity,identity);
    if(delayed){const pending=delayed;delayed=null;return pending.promise;}
    if(readFailure)throw Error('offline');
    return cart();
  },
  listCustomBag:async()=>({items:[],total:0}),
  updateCartQuantity:async(id,next,config)=>{assert.equal(id,'line');assert.equal(config._authScope,scope);assert.equal(config._securityIdentity,identity);writes.push(['reduce',next]);quantity=next;},
  removeCartItem:async(id,config)=>{assert.equal(id,'line');assert.equal(config._authScope,scope);writes.push(['remove']);quantity=0;}
};
const theme={colors:{}};
const toast={error: message=>notices.push(message),info:message=>notices.push(message)};
const tokens={spacing:{xs:4,sm:8,md:12,lg:16,xl2:32},radius:{sm:6,md:8,lg:12}};
const native={View:'View',Pressable:'Pressable',ScrollView:'ScrollView',StyleSheet:{create:x=>x}};
const mocks={
  react:React,'react-native':native,'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},
  'expo-router':{router:{replace:route=>routes.push(route)},Stack:{Screen:'StackScreen'}},
  '@/src/api/StoreApi':{MobileStoreApi:storeApi},
  '@/src/api/httpClient':{getApiSessionScope:()=>scope,getApiSecurityIdentity:()=>identity},
  '@/src/auth/AuthContext':{useAuth:()=>({status:'authenticated',user:{id:actor,firstName:'Test',lastName:'Buyer',email:'buyer@example.invalid'}})},
  '@/src/features/bagging/BagCountContext':{useBagCount:()=>({count:{combinedCount:3,standardQuantity:3,customLineCount:0},loading:false,refreshGlobalBagCount:async()=>{}})},
  '@/src/utils/mobileNavigation':{drillDownPush:route=>routes.push(route)},
  '@/src/utils/navPerf':{navPerf:{tap(){},navigationCalled(){},screenMounted(){},firstVisibleUi(){},dataReady(){}}},
  '@/src/theme/ThemeProvider':{useTheme:()=>({theme})},
  '@/src/toast/ToastContext':{useToast:()=>toast},
  '@/src/styles/tokens':{tokens},
  '@/components/ui/AppBottomSheet':{AppBottomSheet:({children,footer})=>React.createElement('BottomSheet',null,children,footer)},
  '@/components/ui/AppText':{AppText:'AppText'},'@/components/ui/Button':{Button:'Button'},'@/components/ui/Card':{Card:'Card'},
  '@/components/icons/AruIcon':{AruIcon:'Icon'},'@/components/ui/StableImage':{StableImage:'Image'},
  '@/components/orders/CustomOrderPriceBreakdown':{CustomOrderPriceBreakdown:'Breakdown'},
  '@/components/currency/PriceEstimateText':{CurrencyChargeNote:'CurrencyNote',PriceEstimateText:'Estimate'},
  '@/src/features/market/marketUtils':{formatMarketPrice:value=>String(value)},
  '@/components/payments/SavedPaymentMethods':{SavedPaymentMethods:'SavedMethods'},
  '@/components/delivery/DeliveryAddressBook':{DeliveryAddressBook:'AddressBook'},
  '@/src/api/PaymentApi':{CHECKOUT_TOTAL_CHANGED:'CHECKOUT_TOTAL_CHANGED',createMobileCheckoutIdempotencyKey:()=> 'fixture',paymentApi:{initializeUnified:async()=>{initialized++;},quoteUnified:async()=>{throw Error('must not quote blocked cart');}}},
  '@/src/utils/money':{formatMoney:value=>String(value)},'@/src/features/delivery/deliveryAddressBook':{displayNameOf:()=>''},
  '@/src/query/queryClient':{queryClient:{invalidateQueries(){}}},
  '@/src/features/checkout/mobileCheckoutPending':{clearPendingMobileCheckout:async()=>{},isReusableCheckoutIntent:()=>false,loadPendingMobileCheckout:async()=>null,savePendingMobileCheckout:async()=>{},PendingCheckoutStorageError:Error},
  '@/src/features/checkout/mobileCheckoutGate':{getMobileCheckoutUnavailableMessage:()=>'',isMobileCheckoutEnabled:()=>true},
  '@/src/api/LegalApi':{getRequiredLegalAcceptances:async()=>[],LEGAL_PAYMENT_DOCUMENT_KEYS:['PAYMENT_POLICY']},
  '@/src/utils/phoneNumber':{isEmptyPhone:()=>true,isValidPhone:()=>false,normalizePhoneToE164:value=>value},
};
const modules=new Map();
function load(relative) {
  if(modules.has(relative))return modules.get(relative);
  const filename=path.join(root,relative),mod={exports:{}};
  const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  vm.runInNewContext(code,{module:mod,exports:mod.exports,AbortController,AbortSignal,require(name){
    if(name in mocks)return mocks[name];
    if(name==='@/src/features/bagging/useScopedStandardCart')return load('src/features/bagging/useScopedStandardCart.ts');
    if(name==='@/src/features/bagging/cartQuantity'||name==='./cartQuantity')return load('src/features/bagging/cartQuantity.ts');
    if(name==='@/src/features/checkout/paymentLaunchAuthority')return load('src/features/checkout/paymentLaunchAuthority.ts');
    if(name==='@/src/features/checkout/customQueueDisclosure')return load('src/features/checkout/customQueueDisclosure.ts');
    if(name==='@/components/orders/CustomQueueTerms')return load('components/orders/CustomQueueTerms.tsx');
    return require(name);
  }},{filename});
  modules.set(relative,mod.exports);return mod.exports;
}
const Sheet=load('components/bagging/MyBagSheet.tsx').default;
const Checkout=load('src/features/checkout/MobileCheckoutScreen.tsx').MobileCheckoutScreen;
const helpers=load('src/features/bagging/cartQuantity.ts');
assert.equal(helpers.normalizeCartQuantityLimit(undefined),undefined);
assert.equal(helpers.normalizeCartQuantityLimit(null),null);
assert.equal(helpers.normalizeCartQuantityLimit('1'),null);
assert.equal(helpers.normalizeCartQuantityLimit(0),0);
assert.equal(helpers.cartLineQuantityBlocked({quantity:3,maxQuantity:1}),true);
assert.equal(helpers.cartLineQuantityBlocked({quantity:3,maxQuantity:undefined}),false);
const text=r=>JSON.stringify(r.toJSON());
const button=(r,title)=>r.root.findAllByType('Button').find(n=>n.props.title===title);
(async()=>{
  let sheet,checkout;
  const props={visible:true,onClose:()=>{}};
  await act(async()=>{sheet=Renderer.create(React.createElement(Sheet,props));});
  assert.match(text(sheet),/buyer Coat/);
  assert.match(text(sheet),/Qty 3/);
  assert.match(text(sheet),/Only 1 available/);
  assert.equal(button(sheet,'Checkout').props.disabled,true);
  await act(async()=>{button(sheet,'Checkout').props.onPress();});
  assert.deepEqual(routes,[]);
  await act(async()=>{checkout=Renderer.create(React.createElement(Checkout));});
  assert.match(text(checkout),/Stock changed for items in your bag/);
  const submit=checkout.root.findAllByType('Button').find(n=>n.props.testID==='mobile-checkout-submit');
  assert.equal(submit.props.disabled,true);
  await act(async()=>{submit.props.onPress();});
  assert.match(notices.at(-1),/Stock changed/);
  assert.equal(initialized,0);
  await act(async()=>checkout.unmount());
  assert.deepEqual(writes,[]);
  await act(async()=>{button(sheet,'Reduce to 1').props.onPress();});
  assert.deepEqual(writes,[['reduce',1]]);
  assert.match(text(sheet),/Qty 1/);
  assert.equal(button(sheet,'Checkout').props.disabled,false);
  readFailure=true;
  await act(async()=>button(sheet,'Refresh').props.onPress());
  assert.match(text(sheet),/Unable to confirm your bag/);
  assert.match(text(sheet),/Qty 1/);
  assert.equal(button(sheet,'Checkout').props.disabled,true);
  readFailure=false;
  let resolve;
  delayed={promise:new Promise(r=>{resolve=r;})};
  await act(async()=>button(sheet,'Refresh').props.onPress());
  const previous=cart();
  actor='other';scope=2;identity='session-two';currentOwner='other';quantity=2;maximum=0;
  await act(async()=>{sheet.update(React.createElement(Sheet,props));});
  assert.match(text(sheet),/other Coat/);
  assert.doesNotMatch(text(sheet),/buyer Coat/);
  await act(async()=>resolve(previous));
  assert.match(text(sheet),/other Coat/);
  assert.doesNotMatch(text(sheet),/buyer Coat/);
  assert.match(text(sheet),/This selection is unavailable/);
  assert.equal(button(sheet,'Checkout').props.disabled,true);
  await act(async()=>button(sheet,'Remove item').props.onPress());
  assert.deepEqual(writes,[['reduce',1],['remove']]);
  assert.doesNotMatch(text(sheet),/other Coat/);
  await act(async()=>sheet.unmount());
  console.log('Mounted Native bag and direct checkout: exact projected stock, explicit adjustment/removal, failed refresh blocks, old-account reply ignored, no payment initialization.');
})().catch(error=>{console.error(error);process.exitCode=1;});
