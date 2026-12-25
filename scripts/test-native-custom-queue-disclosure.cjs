const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const ts=require('typescript');
const React=require('react');const Renderer=require('react-test-renderer');const {act}=React;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.join(__dirname,'..');
const now=Date.now();
const custom={lineId:'session-one',lineType:'CUSTOM_ORDER',brandId:'brand-one',brandName:'Fixture brand',name:'Fixture garment',quantity:1,lineTotal:1000,unitPrice:1000,lineTotalMinor:100000,queueJumpFeeMinor:20000,prioritySelected:true};
const standard={lineId:'standard-one',lineType:'STANDARD_ITEM',brandId:'brand-two',brandName:'Other brand',name:'Fixture shirt',quantity:1,lineTotal:400,unitPrice:400};
const terms={waitingDays:42,retainOpensHoursBeforeExpiry:48,retainClosesHoursBeforeExpiry:12,cancellationVatWithheld:true,garmentDeductionPercent:10,jumpDeductionPercent:10,deliveryRefundedInFull:true,paidPriorityPercent:20,maxConsecutivePriorityPromotions:2,capturedBeforeActive:true,laneAndDatesNotGuaranteed:true,paidJumpOptional:true,shopperCancellationProcessingFeeRefunded:false,companyCausedPaymentRecoverySeparatePolicy:true};
const line={lineId:custom.lineId,brandId:custom.brandId,brandName:custom.brandName,advisory:'WAIT_EXPECTED',protectedUpNext:true,waitingCount:3,prioritySelected:true,priorityAvailable:true,jumpFeeMinor:20000,lineTotalMinor:100000,currency:'NGN'};
function offer(n,required=true) {return {status:'AVAILABLE',required,quoteId:`11111111-1111-4111-8111-11111111111${n}`,version:'CUSTOM_QUEUE_WAIT_V1',paymentPolicyVersion:'test-policy-v1',digest:String(n).repeat(64),quotedAt:new Date(now).toISOString(),expiresAt:new Date(now+600000).toISOString(),terms,lines:[line]};}
const quote=(disclosure,items=[custom,standard])=>({currency:'NGN',payable:true,items,standardSubtotal:400,customSubtotal:1000,subtotal:1400,shippingBrandCount:2,shippingRatePerBrand:0,shippingCost:0,discountAmount:0,grandTotal:1400,grandTotalMinor:140000,exceedsCheckoutLimit:false,blockedLines:[],quotedAt:new Date(now).toISOString(),expiresAt:new Date(now+600000).toISOString(),customQueueDisclosure:disclosure});
let fixture=quote(offer(1)),requests=[],routes=[],quoteReads=0,failOnce=false,pending=null,bagRows=[{sessionId:custom.lineId,sourceTitle:custom.name,currency:'NGN',priceSummary:{},isPriceLockExpired:false}];
const user={id:'buyer-fixture',firstName:'Demo',lastName:'Shopper',email:'test@example.invalid',phoneNumber:'+2348012345678'};
const address={id:'address-one',firstName:'Demo',lastName:'Shopper',contactEmail:user.email,phone:user.phoneNumber,street:'Fixture street',apartment:'',city:'Lagos',state:'Lagos',postalCode:'',country:'Nigeria'};
const auth={status:'authenticated',user};const count={combinedCount:2};const toast={info(){},error(){}};const theme={colors:{bg:'white',surface:'white',surfaceAlt:'white',border:'gray',primarySoft:'purple'}};
const refreshGlobalBagCount=async()=>{};const proof={documentKey:'PAYMENT_POLICY',version:'test-policy-v1'};
const api={quoteUnified:async()=>{quoteReads++;return fixture;},initializeUnified:async(request)=>{requests.push(request);if(failOnce){failOnce=false;fixture=quote(offer(2));throw {response:{status:409,data:{code:'CUSTOM_QUEUE_DISCLOSURE_REQUOTE_REQUIRED'}}};}return {reference:'synthetic-only',gateway:'PAYSTACK',checkoutSessionId:'fixture'};},validateSavedCard:async()=>({sessionId:'fixture'})};
const mocks={
 react:React,'react-native':{View:'View',ScrollView:'ScrollView',Pressable:'Pressable',StyleSheet:{create:v=>v}},'expo-router':{router:{replace:r=>routes.push(r)},Stack:{Screen:'StackScreen'}},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},
 '@/components/payments/SavedPaymentMethods':{SavedPaymentMethods:'SavedPaymentMethods'},'@/components/orders/CustomOrderPriceBreakdown':{CustomOrderPriceBreakdown:'CustomOrderPriceBreakdown'},'@/src/api/StoreApi':{MobileStoreApi:{listCustomBag:async()=>({items:bagRows})}},'@/src/utils/mobileNavigation':{drillDownPush:r=>routes.push(r)},
 '@/components/ui/AppText':{AppText:'AppText'},'@/components/delivery/DeliveryAddressBook':{DeliveryAddressBook:'DeliveryAddressBook'},'@/components/ui/Button':{Button:'Button'},'@/components/currency/PriceEstimateText':{CurrencyChargeNote:'CurrencyChargeNote'},'@/components/ui/Card':{Card:'Card'},
 '@/src/api/PaymentApi':{paymentApi:api,CHECKOUT_TOTAL_CHANGED:'CHECKOUT_TOTAL_CHANGED',createMobileCheckoutIdempotencyKey:()=>`synthetic-${requests.length}`},'@/src/utils/money':{formatMoney:(n,c)=>`${c} ${n}`,currencySymbol:c=>`${c} `},'@/src/features/delivery/deliveryAddressBook':{displayNameOf:()=> 'Demo Shopper'},'@/src/auth/AuthContext':{useAuth:()=>auth},'@/src/query/queryClient':{queryClient:{invalidateQueries(){}}},'@/src/features/bagging/BagCountContext':{useBagCount:()=>({count,refreshGlobalBagCount})},
 '@/src/features/checkout/mobileCheckoutPending':{clearPendingMobileCheckout:async()=>{pending=null},isReusableCheckoutIntent:()=>false,loadPendingMobileCheckout:async()=>pending,savePendingMobileCheckout:async v=>{pending=v},PendingCheckoutStorageError:class extends Error{}},'@/src/features/checkout/mobileCheckoutGate':{isMobileCheckoutEnabled:()=>true,getMobileCheckoutUnavailableMessage:()=>''},'@/src/styles/tokens':{tokens:{spacing:{lg:8,xl2:8,sm:6,md:8,xs:4},radius:{lg:10,sm:3}}},'@/src/theme/ThemeProvider':{useTheme:()=>({theme})},'@/src/toast/ToastContext':{useToast:()=>toast},'@/src/utils/navPerf':{navPerf:{screenMounted(){},firstVisibleUi(){},dataReady(){}}},'@/src/api/LegalApi':{LEGAL_PAYMENT_DOCUMENT_KEYS:['PAYMENT_POLICY'],getRequiredLegalAcceptances:async()=>[proof]},'@/src/utils/phoneNumber':{isEmptyPhone:()=>false,isValidPhone:()=>true,normalizePhoneToE164:v=>v}
};
const loaded=new Map();function load(file){if(loaded.has(file))return loaded.get(file).exports;const m={exports:{}};loaded.set(file,m);const text=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;vm.runInNewContext(text,{module:m,exports:m.exports,require:n=>n in mocks?mocks[n]:n.startsWith('@/')?load(n.slice(2)+'.ts'):require(n),Date,AbortController,setTimeout,clearTimeout,console});return m.exports;}
const Screen=load('src/features/checkout/MobileCheckoutScreen.tsx').MobileCheckoutScreen;
const model=load('src/features/checkout/customQueueDisclosure.ts');
const tick=()=>new Promise(r=>setImmediate(r));
const render=async(q,customBag=true)=>{fixture=q;pending=null;bagRows=customBag?[{sessionId:custom.lineId,sourceTitle:custom.name,currency:'NGN',priceSummary:{},isPriceLockExpired:false}]:[];let screen;await act(async()=>{screen=Renderer.create(React.createElement(Screen));await tick()});await act(async()=>{screen.root.findByType('DeliveryAddressBook').props.onSelect(address);await tick()});return screen;};
const checkbox=(screen,label)=>screen.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label);
const click=async(node)=>act(async()=>{node.props.onPress();await tick()});
const submit=screen=>screen.root.findAllByType('Button').find(b=>b.props.testID==='mobile-checkout-submit');
const acceptBase=async screen=>{await click(checkbox(screen,'Accept Payment Policy'));await click(checkbox(screen,'Accept payment processing fee'));};
const close=screen=>act(async()=>screen.unmount());
(async()=>{
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1))).kind,'available');
 assert.equal(model.parseCustomQueueDisclosure(quote({...offer(1),lines:[{...line,lineId:'wrong'}]})).kind,'invalid');
 assert.equal(model.parseCustomQueueDisclosure(quote({...offer(1),expiresAt:new Date(now-1).toISOString()})).kind,'invalid');
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1),[{...custom,brandId:null},standard]),[custom.lineId]).kind,'invalid','real B242 old null brand projection must never be accepted');
 for(const changed of [{brandId:'other-brand'},{lineTotalMinor:100001},{lineTotal:1000.01},{queueJumpFeeMinor:19999},{prioritySelected:false},{quantity:2},{lineTotalMinor:undefined},{queueJumpFeeMinor:undefined},{prioritySelected:undefined}]){
  assert.equal(model.parseCustomQueueDisclosure(quote(offer(1),[{...custom,...changed},standard]),[custom.lineId]).kind,'invalid',JSON.stringify(changed));
 }
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1)),[custom.lineId]).kind,'available');
 for(const changed of [{paidJumpOptional:false},{shopperCancellationProcessingFeeRefunded:true},{companyCausedPaymentRecoverySeparatePolicy:false},{paidJumpOptional:undefined}]){assert.equal(model.parseCustomQueueDisclosure(quote({...offer(1),terms:{...terms,...changed}}),[custom.lineId]).kind,'invalid','explicit fee policy evidence required');}
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1)),['different-session']).kind,'invalid');
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1)),[custom.lineId,custom.lineId]).kind,'invalid');
 assert.equal(model.parseCustomQueueDisclosure(quote(undefined,[standard]),[custom.lineId]).kind,'invalid','legacy reply cannot silently omit an expected custom line');
 assert.equal(model.parseCustomQueueDisclosure(quote(undefined),[custom.lineId]).kind,'absent','legacy compatibility only matches exact expected custom lines');
 assert.equal(model.parseCustomQueueDisclosure(quote(null),[custom.lineId]).kind,'invalid','explicit null is not legacy');
 assert.equal(model.parseCustomQueueDisclosure({...quote(offer(1)),expiresAt:new Date(now-1).toISOString()},[custom.lineId]).kind,'invalid');
 assert.equal(model.parseCustomQueueDisclosure(quote({...offer(1),expiresAt:new Date(now+600001).toISOString()}),[custom.lineId]).kind,'invalid','disclosure cannot outlive checkout quote');
 assert.equal(model.parseCustomQueueDisclosure({...quote(offer(1)),items:null},[custom.lineId]).kind,'invalid');
 assert.equal(model.queueMinorToMajor(1234,'XOF'),1234);assert.equal(model.queueMinorToMajor(1234,'BHD'),1.234);assert.equal(model.queueMinorToMajor(1234,'NGN'),12.34);
 const bhd={...quote(offer(1),[{...custom,lineTotal:1.234,lineTotalMinor:1234,queueJumpFeeMinor:200},standard]),currency:'BHD',customQueueDisclosure:{...offer(1),lines:[{...line,lineTotalMinor:1234,jumpFeeMinor:200,currency:'BHD'}]}};
 assert.equal(model.parseCustomQueueDisclosure(bhd,[custom.lineId]).kind,'available');

 let screen=await render(quote(offer(1)));const oldReads=quoteReads;
 const ui=JSON.stringify(screen.toJSON());assert.match(ui,/Fixture brand/);assert.match(ui,/Waiting expected/);assert.match(ui,/Up Next is protected/);assert.match(ui,/position or delivery date/);assert.match(ui,/Priority fee:/);assert.match(ui,/NGN 200/);assert.match(ui,/42/);assert.match(ui,/Paid queue jump is optional/);assert.match(ui,/payment processing fee is not refunded/);assert.match(ui,/Company-caused or stuck-payment/);assert.doesNotMatch(ui,/Other brand ·/);
 await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await click(submit(screen));assert.equal(requests.length,0);
 await click(checkbox(screen,'Accept custom-order waiting terms'));assert.equal(submit(screen).props.disabled,false);
 failOnce=true;await click(submit(screen));assert.equal(requests.length,1);assert.equal(routes.length,0);assert(quoteReads>oldReads);assert.deepEqual(JSON.parse(JSON.stringify(requests[0].customQueueDisclosureAcceptance)),{quoteId:offer(1).quoteId,version:offer(1).version,digest:offer(1).digest,accepted:true});
 assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);assert.equal(submit(screen).props.disabled,true);
 await acceptBase(screen);await click(checkbox(screen,'Accept custom-order waiting terms'));await click(submit(screen));assert.equal(requests.length,2);assert.equal(requests[1].customQueueDisclosureAcceptance.quoteId,offer(2).quoteId);assert.equal(routes.length,1);await close(screen);
 screen=await render(quote(offer(1,false)));await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await click(submit(screen));assert.equal(requests.length,2,'modern AVAILABLE requires explicit acceptance even while legacy enforcement off');await click(checkbox(screen,'Accept custom-order waiting terms'));await click(submit(screen));assert.equal(requests.length,3);assert.equal(requests[2].customQueueDisclosureAcceptance.quoteId,offer(1).quoteId);await close(screen);
 screen=await render(quote({status:'UNAVAILABLE',required:true,reason:'QUEUE_ADVISORY_UNAVAILABLE'}));await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await click(submit(screen));assert.equal(requests.length,3);await close(screen);
 screen=await render(quote({status:'UNAVAILABLE',required:false,reason:'QUEUE_ADVISORY_UNAVAILABLE'}));await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);assert.equal(checkbox(screen,'Accept custom-order waiting terms'),undefined);assert.match(JSON.stringify(screen.toJSON()),/could not confirm current queue availability/);await click(submit(screen));assert.equal(requests.length,3);await close(screen);
 screen=await render(quote(offer(1)));await acceptBase(screen);await click(checkbox(screen,'Accept custom-order waiting terms'));assert.equal(submit(screen).props.disabled,false);
 fixture=quote({...offer(1),digest:'3'.repeat(64)});await click(screen.root.findAllByType('Button').find(b=>b.props.title==='Refresh bag'));
 assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);assert.equal(submit(screen).props.disabled,true);await close(screen);
 screen=await render(quote({...offer(1),paymentPolicyVersion:'unavailable-policy'}));await acceptBase(screen);assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.disabled,true);assert.equal(submit(screen).props.disabled,true);await close(screen);
 screen=await render(quote({...offer(1),digest:'wrong'}));await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await close(screen);
 for(const wrong of [quote(offer(1),[{...custom,brandId:null},standard]),quote(offer(1),[{...custom,lineTotalMinor:99999},standard]),quote(null),quote(undefined,[standard])]){
  screen=await render(wrong);await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await click(submit(screen));assert.equal(requests.length,3);assert.match(JSON.stringify(screen.toJSON()),/waiting terms unavailable/);await close(screen);
 }

 screen=await render(quote(undefined,[standard]),false);await acceptBase(screen);assert.equal(checkbox(screen,'Accept custom-order waiting terms'),undefined);assert.equal(submit(screen).props.disabled,false);await click(submit(screen));assert.equal(requests.length,4);assert(!('customQueueDisclosureAcceptance' in requests[3]));await close(screen);
 console.log('Native mounted checkout: exact mixed-line advisory, explicit consent for AVAILABLE even enforcement OFF, UNAVAILABLE always blocks, typed 409 refresh and uncheck, malformed/expired/unavailable fail closed, legacy standard unaffected. Synthetic calls only.');
})().catch(e=>{console.error(e);process.exitCode=1});
