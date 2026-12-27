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
let actor='buyer', reads=0;
const proof={reference:'TH-UC-example',gateway:'PAYSTACK',state:'ORDER_READY',amount:97500,paymentBreakdown:{scope:'PAYMENT',currency:'NGN',transactionNetMinor:9750000,processingFeeMinor:158630,totalDebitedMinor:9908630,differenceMinor:null,evidence:'VERIFIED'},currency:'NGN',orderCount:2};
const rows=[proof,new Error('unavailable'),{...proof,paymentBreakdown:undefined,processingFee:999,totalCharged:111}];
const paymentApi={getBuyerPaymentStatus:async(ref,signal)=>{assert.equal(ref,proof.reference);assert(signal instanceof AbortSignal);reads++;const row=rows.shift();if(row instanceof Error)throw row;return row;}};
const mocks={react:React,'react-native':{View:'View'},'expo-router':{router:{push:()=>{}}},
  '@/components/ui/AppText':{AppText:'AppText'},'@/components/ui/Button':{Button:'Button'},'@/components/ui/Card':{Card:'Card'},
  '@/src/api/PaymentApi':{paymentApi},'@/src/auth/AuthContext':{useAuth:()=>({status:'authenticated',user:{id:actor}})}};
function load(relative){
  const module={exports:{}},filename=path.join(root,relative);
  const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  vm.runInNewContext(code,{module,exports:module.exports,AbortController,AbortSignal,Intl,require(name){if(name in mocks)return mocks[name];if(name==='@/components/orders/BuyerPaymentFigures')return load('components/orders/BuyerPaymentFigures.tsx');if(name==='@/src/features/checkout/actualPaymentBreakdown')return load('src/features/checkout/actualPaymentBreakdown.ts');if(name==='@/src/utils/money')return load('src/utils/money.ts');return require(name);}},{filename});
  return module.exports;
}
const Receipt=load('components/orders/OrderCheckoutReceipt.tsx').OrderCheckoutReceipt;
const text=renderer=>JSON.stringify(renderer.toJSON());
(async()=>{
  let r;
  await act(async()=>{r=Renderer.create(React.createElement(Receipt,{reference:proof.reference}));await Promise.resolve();});
  assert.match(text(r),/97,500.00/);assert.match(text(r),/1,586.30/);assert.match(text(r),/99,086.30/);assert.match(text(r),/whole checkout, not just this order/);assert.match(text(r),/"Amount"/);assert.match(text(r),/"Processing fee"/);assert.match(text(r),/"Total charge"/);
  actor='other';
  await act(async()=>{r.update(React.createElement(Receipt,{reference:proof.reference}));await Promise.resolve();});
  assert(!text(r).includes('99,086.30'));assert.match(text(r),/Payment breakdown unavailable/);
  const button=r.root.findAllByType('Button').find(n=>n.props.title==='Retry');
  await act(async()=>{button.props.onPress();await Promise.resolve();});
  assert(!text(r).includes('99,086.30'));assert(!text(r).includes('999.00'));assert.match(text(r),/Actual fee and total charged are not available/);assert.equal(reads,3);
  await act(async()=>r.unmount());
  console.log('Mounted standard order checkout receipt: exact checkout-wide amounts, buyer isolation, failure/retry, no unproven fee.');
})().catch(error=>{console.error(error);process.exitCode=1;});
