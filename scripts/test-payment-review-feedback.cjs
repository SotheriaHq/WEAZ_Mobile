const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const React=require('react');
const Renderer=require('react-test-renderer');
const {act}=React;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
const reference='TH-UC-review-fixture';
const review={reference,gateway:'PAYSTACK',subjectType:'UNIFIED_CHECKOUT',state:'REVIEW',status:'PROCESSING',amount:97500,currency:'NGN',orderCount:0,createdAt:'2026-01-01',updatedAt:'2026-01-01'};
const reviewDebit={...review,paymentBreakdown:{scope:'PAYMENT',currency:'NGN',transactionNetMinor:9750000,processingFeeMinor:null,totalDebitedMinor:10000000,differenceMinor:250000,evidence:'REVIEW'}};
let apiScope=1,actorId='buyer-fixture',readGate=null,clears=[],reads=0,verifies=0,rows=[review,reviewDebit,{...review,state:'ORDER_READY',status:'PAID',orderCount:1,updatedAt:'2026-01-02',paymentBreakdown:{scope:'PAYMENT',currency:'NGN',transactionNetMinor:9750000,processingFeeMinor:158630,totalDebitedMinor:9908630,differenceMinor:null,evidence:'VERIFIED'}}];
const routerCalls=[];let routeParams={reference};
const paymentApi={
  getBuyerPaymentStatus:async(ref,signal,config)=>{assert.equal(ref,reference);assert.equal(config._authScope,apiScope);assert(signal instanceof AbortSignal);reads++;if(readGate){const gate=readGate;readGate=null;gate.enter();await gate.wait;return gate.result;}return rows.shift()||review;},
  listBuyerPaymentHistory:async()=>({items:[review],nextCursor:null}),
  verifyWithStatus:async()=>{verifies++;throw Error('Review must not verify');},
  verifyCustomOrderByReference:async()=>{verifies++;throw Error('Review must not verify');},
};
const mockRouter={replace:route=>routerCalls.push(route),push:route=>routerCalls.push(route)};
const useFocusEffect=cb=>React.useEffect(cb,[cb]);
const paidAttempt={id:'paid',reference:'TH-UC-paid-fixture',status:'PAID',scope:'CHECKOUT',amount:97500,currency:'NGN',paymentBreakdown:{scope:'PAYMENT',currency:'NGN',transactionNetMinor:9750000,processingFeeMinor:158630,totalDebitedMinor:9908630,differenceMinor:null,evidence:'VERIFIED'}};
let attemptRows=[ [paidAttempt, {...paidAttempt,id:'refunded',reference:'refund-reference',status:'REFUNDED',paymentBreakdown:{...paidAttempt.paymentBreakdown,processingFeeMinor:0,totalDebitedMinor:9750000}}], new Error('unavailable'), [] ];
const attemptReads=[];
const mocks={
  '@/src/api/BuyerOrdersApi':{BuyerOrdersApi:{listCustomPaymentAttempts:async(orderId,signal)=>{assert(signal instanceof AbortSignal);attemptReads.push(orderId);const next=attemptRows.shift();if(next instanceof Error)throw next;return next;}}},
  '@/src/styles/tokens':{tokens:{spacing:{xs:4,sm:8}}},
  react:React,'react-native':{ScrollView:'ScrollView',View:'View'},
  'expo-router':{router:mockRouter,useFocusEffect,useLocalSearchParams:()=>routeParams},
  'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},
  '@/components/ui/AppText':{AppText:'AppText'},'@/components/ui/Button':{Button:'Button'},
  '@/components/ui/AppBackButton':{AppBackButton:'AppBackButton'},'@/components/ui/Card':{Card:'Card'},
  '@/src/utils/mobileNavigation':{dismissToSource:route=>routerCalls.push({dismiss:route})},
  '@/src/api/httpClient':{getApiSessionScope:()=>apiScope},'./mobileCheckoutPending':{clearPendingMobileCheckout:async(actor,expected)=>{clears.push({actor,reference:expected.reference});return true;}},
  '@/src/api/PaymentApi':{paymentApi},'@/src/auth/AuthContext':{useAuth:()=>({status:'authenticated',user:{id:actorId}})},
};
const cache=new Map();
function load(relative){
  const filename=path.join(root,relative);
  if(cache.has(filename))return cache.get(filename);
  const module={exports:{}};
  const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  vm.runInNewContext(code,{module,exports:module.exports,AbortController,AbortSignal,Date,Intl,URLSearchParams,require(name){
    if(name in mocks)return mocks[name];
    if(name==='@/components/orders/BuyerPaymentHistoryPanel')return load('components/orders/BuyerPaymentHistoryPanel.tsx');
    if(name==='@/components/orders/BuyerPaymentFigures')return load('components/orders/BuyerPaymentFigures.tsx');
    if(name==='@/src/features/checkout/actualPaymentBreakdown')return load('src/features/checkout/actualPaymentBreakdown.ts');
    if(name==='@/src/utils/money')return load('src/utils/money.ts');
    if(name==='./paymentReviewPresentation'||name==='@/src/features/checkout/paymentReviewPresentation')return load('src/features/checkout/paymentReviewPresentation.ts');
    return require(name);
  }},{filename});
  cache.set(filename,module.exports);return module.exports;
}
const Screen=load('src/features/checkout/MobilePaymentStatusRecovery.tsx').default;
const History=load('app/payment-history.tsx').default;
const InlineHistory=load('components/orders/BuyerPaymentHistoryPanel.tsx').BuyerPaymentHistoryPanel;
const CustomHistory=load('components/orders/CustomOrderPaymentHistory.tsx').CustomOrderPaymentHistory;
const text=renderer=>JSON.stringify(renderer.toJSON());
const buttons=renderer=>renderer.root.findAllByType('Button');
const click=async(renderer,title)=>{const b=buttons(renderer).find(n=>n.props.title===title);assert(b,`Missing ${title}`);await act(async()=>{b.props.onPress();await Promise.resolve();});};
(async()=>{
  let renderer;
  await act(async()=>{renderer=Renderer.create(React.createElement(Screen));await Promise.resolve();});
  assert.match(text(renderer),/We’re confirming your payment/);
  assert.match(text(renderer),/You don’t need to do anything right now/);
  assert.match(text(renderer),/No order has been created yet/);
  assert.match(text(renderer),/Last updated:/);assert.match(text(renderer),/Last checked:/);
  assert(!buttons(renderer).some(n=>n.props.title==='Open my orders'||n.props.title==='Verify again'));
  assert(!text(renderer).includes('discrepancy'));assert.equal(reads,1);assert.equal(clears.length,0);
  await click(renderer,'Refresh status');assert.equal(reads,2);
  assert.match(text(renderer),/Still under review/);assert.match(text(renderer),/100,000.00/);assert.match(text(renderer),/Actual processing fee is not available/);assert(!text(renderer).includes('2,500.00'));assert.equal(verifies,0);
  await click(renderer,'Back to payment history');assert.equal(routerCalls.at(-1),'/payment-history');
  await click(renderer,'Refresh status');assert.equal(reads,3);
  assert.match(text(renderer),/Payment confirmed; order ready/);
  assert.match(text(renderer),/1,586.30/);assert.match(text(renderer),/99,086.30/);
  assert(buttons(renderer).some(n=>n.props.title==='Open my orders'));assert(!text(renderer).includes('Still under review'));
  assert.equal(verifies,0);assert.deepEqual(clears,[{actor:'buyer-fixture',reference}]);
  await act(async()=>renderer.unmount());
  let enter,release;const entered=new Promise(r=>enter=r),wait=new Promise(r=>release=r);
  readGate={enter,wait,result:{...review,state:'ORDER_READY',status:'PAID',orderCount:1}};
  await act(async()=>{renderer=Renderer.create(React.createElement(Screen));await Promise.resolve()});await entered;
  const readBeforeSwitch=reads,clearBeforeSwitch=clears.length;actorId='other-fixture';apiScope++;
  await act(async()=>{renderer.update(React.createElement(Screen));release();await Promise.resolve()});
  assert.equal(reads,readBeforeSwitch);assert.equal(clears.length,clearBeforeSwitch);assert.match(text(renderer),/Payment reference unavailable/);assert(!text(renderer).includes(reference));
  await act(async()=>renderer.unmount());actorId='buyer-fixture';
  await act(async()=>{renderer=Renderer.create(React.createElement(History));await Promise.resolve();});
  assert.match(text(renderer),/We’re confirming your payment/);assert(!text(renderer).includes('discrepancy'));
  await click(renderer,'View payment status');
  assert.deepEqual(JSON.parse(JSON.stringify(routerCalls.at(-1))),{pathname:'/payment',params:{reference,gateway:'PAYSTACK',statusOnly:'1'}});
  await act(async()=>renderer.unmount());
  await act(async()=>{renderer=Renderer.create(React.createElement(InlineHistory,{origin:'orders'}));await Promise.resolve();});
  assert.match(text(renderer),/We’re confirming your payment/);
  await click(renderer,'View payment status');
  assert.deepEqual(JSON.parse(JSON.stringify(routerCalls.at(-1))),{pathname:'/payment',params:{reference,gateway:'PAYSTACK',statusOnly:'1',historyOrigin:'orders'}});
  await act(async()=>renderer.unmount());
  routeParams={reference,historyOrigin:'orders'};rows=[review];
  await act(async()=>{renderer=Renderer.create(React.createElement(Screen));await Promise.resolve();});
  await click(renderer,'Back to payment history');
  assert.deepEqual(JSON.parse(JSON.stringify(routerCalls.at(-1))),{dismiss:{pathname:'/orders',params:{section:'payments'}}});
  await act(async()=>renderer.root.findByType('AppBackButton').props.onPress());
  assert.deepEqual(JSON.parse(JSON.stringify(routerCalls.at(-1))),{dismiss:{pathname:'/orders',params:{section:'payments'}}});
  assert.equal(verifies,0);
  await act(async()=>renderer.unmount());
  // Unknown origin is not an arbitrary route and preserves the existing history fallback.
  routeParams={reference,historyOrigin:'https://other.invalid'};rows=[review];
  await act(async()=>{renderer=Renderer.create(React.createElement(Screen));await Promise.resolve();});
  await click(renderer,'Back to payment history');assert.equal(routerCalls.at(-1),'/payment-history');
  await act(async()=>renderer.unmount());routeParams={reference};
  await act(async()=>{renderer=Renderer.create(React.createElement(CustomHistory,{orderId:'first'}));await Promise.resolve();});
  assert.match(text(renderer),/TH-UC-paid-fixture/);
  assert.match(text(renderer),/97,500.00/);assert.match(text(renderer),/1,586.30/);assert.match(text(renderer),/99,086.30/);
  assert.match(text(renderer),/entire checkout/);assert.match(text(renderer),/Original total charged/);assert.match(text(renderer),/₦0.00/);
  await act(async()=>{renderer.update(React.createElement(CustomHistory,{orderId:'second'}));await Promise.resolve();});
  assert.match(text(renderer),/Payment attempts could not be loaded/);
  assert(!text(renderer).includes('TH-UC-paid-fixture'));assert(!text(renderer).includes('No payment attempts yet'));
  await click(renderer,'Retry');assert.match(text(renderer),/No payment attempts yet/);
  assert.deepEqual(attemptReads,['first','second','second']);
  await act(async()=>renderer.unmount());
  const Figures=load('components/orders/BuyerPaymentFigures.tsx').BuyerPaymentFigures;
  const billing={amount:3000,currency:'NGN',status:'PAID',paymentBreakdown:{scope:'PAYMENT',currency:'NGN',transactionNetMinor:300000,processingFeeMinor:null,totalDebitedMinor:300000,differenceMinor:null,evidence:'VERIFIED'}};
  await act(async()=>{renderer=Renderer.create(React.createElement(Figures,{item:billing}));});
  assert.match(text(renderer),/Total charged/);assert.match(text(renderer),/3,000.00/);
  assert.match(text(renderer),/Actual processing fee is not available/);
  assert(!text(renderer).includes('₦0.00'));
  await act(async()=>renderer.unmount());
  console.log('Mounted native review status and history passed: neutral copy, read-only refresh with unchanged and changed state, safe history exit, actual order-link guard, no provider verification.');
})().catch(error=>{console.error(error);process.exitCode=1;});
