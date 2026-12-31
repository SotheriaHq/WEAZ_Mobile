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
let loadGate=null,validateGate=null,initializeGate=null,saves=[],invalidations=[],refreshes=0,sessionScope=1,clockOffset=0;
const RealDate=Date;class TestDate extends RealDate {constructor(...args){super(...(args.length?args:[RealDate.now()+clockOffset]));}static now(){return RealDate.now()+clockOffset;}}let fixture=quote(undefined,[standard]),requests=[],routes=[],quoteReads=0,failOnce=false,failNetworkOnce=false,serverReuse=undefined,serverAction=undefined,pending=null,bagRows=[{sessionId:custom.lineId,sourceTitle:custom.name,currency:'NGN',priceSummary:{},isPriceLockExpired:false}];
const user={id:'buyer-fixture',firstName:'Demo',lastName:'Shopper',email:'test@example.invalid',phoneNumber:'+2348012345678'};
const address={id:'address-one',firstName:'Demo',lastName:'Shopper',contactEmail:user.email,phone:user.phoneNumber,street:'Fixture street',apartment:'',city:'Lagos',state:'Lagos',postalCode:'',country:'Nigeria'};
const auth={status:'authenticated',user};const count={combinedCount:2};const toast={info(){},error(){}};const theme={colors:{text:'black',bg:'white',surface:'white',surfaceAlt:'white',border:'gray',primarySoft:'purple'}};
const refreshGlobalBagCount=async()=>{refreshes++;};const proof={documentKey:'PAYMENT_POLICY',version:'test-policy-v1'};
const api={quoteUnified:async(_state,_signal,config,destination)=>{assert.equal(config?._authScope,sessionScope);assert.equal(typeof destination?.street,'string');assert.equal(destination?.city,address.city);assert.equal(destination?.state,address.state);assert.equal(destination?.country,address.country);assert(!('phone' in destination)&&!('firstName' in destination));quoteReads++;return fixture;},initializeUnified:async(request,config)=>{assert.equal(config?._authScope,sessionScope);requests.push(request);if(failNetworkOnce){failNetworkOnce=false;throw {response:{status:503,data:{message:'fixture lost response'}}};}if(initializeGate){const gate=initializeGate;initializeGate=null;gate.enter();await gate.wait;}if(failOnce){failOnce=false;fixture=quote(offer(2));throw {response:{status:409,data:{code:'CUSTOM_QUEUE_DISCLOSURE_REQUOTE_REQUIRED'}}};}const marker=serverReuse;serverReuse=undefined;const action=serverAction;serverAction=undefined;return {reference:'synthetic-only',gateway:'PAYSTACK',checkoutSessionId:'fixture',status:action?.status??'REQUIRES_ACTION',nextAction:{type:action?.type??'INLINE_POPUP'},authorizationUrl:action?.url??'https://checkout.paystack.com/fixture',...(marker==='missing'?{}:{reused:marker??false})};},validateSavedCard:async(_request,config)=>{assert.equal(config?._authScope,sessionScope);if(validateGate){const gate=validateGate;validateGate=null;gate.enter();await gate.wait;}return {sessionId:'fixture'};}};
class PendingCheckoutIntentChangedError extends Error{}
let keySequence=0;
const mocks={
 '@/src/api/httpClient':{getApiSessionScope:()=>sessionScope},
 '@/src/features/bagging/useScopedStandardCart':{useScopedStandardCart:()=>({canCheckout:true,current:()=>true,blocked:false,error:null})},
 react:React,'react-native':{View:'View',ScrollView:'ScrollView',Pressable:'Pressable',StyleSheet:{create:v=>v}},'expo-router':{router:{replace:r=>routes.push(r)},Stack:{Screen:'StackScreen'}},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},
 '@/components/payments/SavedPaymentMethods':{SavedPaymentMethods:'SavedPaymentMethods'},'@/components/orders/CustomOrderPriceBreakdown':{CustomOrderPriceBreakdown:'CustomOrderPriceBreakdown'},'@/src/api/StoreApi':{MobileStoreApi:{listCustomBag:async()=>({items:bagRows})}},'@/src/utils/mobileNavigation':{drillDownPush:r=>routes.push(r)},
 '@/components/ui/AppText':{AppText:'AppText'},'@/components/ui/AppBottomSheet':{AppBottomSheet:({visible,children,...props})=>visible?React.createElement('AppBottomSheet',props,children):null},'@/components/delivery/DeliveryAddressBook':{DeliveryAddressBook:'DeliveryAddressBook'},'@/components/ui/Button':{Button:'Button'},'@/components/currency/PriceEstimateText':{CurrencyChargeNote:'CurrencyChargeNote'},'@/components/ui/Card':{Card:'Card'},
 '@/src/api/PaymentApi':{paymentApi:api,approvedHostedPaymentUrl:value=>value==='https://checkout.paystack.com/fixture'?value:null,CHECKOUT_TOTAL_CHANGED:'CHECKOUT_TOTAL_CHANGED',createMobileCheckoutIdempotencyKey:()=>`synthetic-${++keySequence}`},'@/src/utils/money':{formatMoney:(n,c)=>`${c} ${n}`,currencySymbol:c=>`${c} `},'@/src/features/delivery/deliveryAddressBook':{displayNameOf:()=> 'Demo Shopper'},'@/src/auth/AuthContext':{useAuth:()=>auth},'@/src/query/queryClient':{queryClient:{invalidateQueries(value){invalidations.push(value);}}},'@/src/features/bagging/BagCountContext':{useBagCount:()=>({count,refreshGlobalBagCount})},
 '@/src/features/checkout/mobileCheckoutPending':{clearPendingMobileCheckout:async()=>{pending=null},isReusableCheckoutIntent:(v,owner,fence,fingerprint)=>Boolean(v?.phase==='SUBMITTING'&&v.userId===owner&&v.sessionFence===fence&&v.intentFingerprint===fingerprint),loadPendingMobileCheckout:async(owner)=>{if(loadGate){const gate=loadGate;loadGate=null;gate.enter();await gate.wait;}return pending?.userId===owner?pending:null;},savePendingMobileCheckout:async(v,stillCurrent=()=>true)=>{assert.equal(typeof stillCurrent,'function');assert(stillCurrent());if(v.phase==='SUBMITTED'&&(pending?.idempotencyKey!==v.idempotencyKey||pending?.userId!==v.userId||pending?.sessionFence!==v.sessionFence||pending?.intentFingerprint!==v.intentFingerprint))throw new PendingCheckoutIntentChangedError();saves.push(v);pending=v},PendingCheckoutStorageError:class extends Error{},PendingCheckoutIntentChangedError},'@/src/features/checkout/mobileCheckoutGate':{isMobileCheckoutEnabled:()=>true,getMobileCheckoutUnavailableMessage:()=>''},'@/src/styles/tokens':{tokens:{spacing:{lg:8,xl2:8,sm:6,md:8,xs:4},radius:{lg:10,sm:3}}},'@/src/theme/ThemeProvider':{useTheme:()=>({theme})},'@/src/toast/ToastContext':{useToast:()=>toast},'@/src/utils/navPerf':{navPerf:{screenMounted(){},firstVisibleUi(){},dataReady(){}}},'@/src/api/LegalApi':{LEGAL_PAYMENT_DOCUMENT_KEYS:['PAYMENT_POLICY'],getRequiredLegalAcceptances:async()=>[proof]},'@/src/utils/phoneNumber':{isEmptyPhone:()=>false,isValidPhone:()=>true,normalizePhoneToE164:v=>v}
};
const loaded=new Map();function load(file){if(loaded.has(file))return loaded.get(file).exports;const m={exports:{}};loaded.set(file,m);const text=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;vm.runInNewContext(text,{module:m,exports:m.exports,require:n=>n in mocks?mocks[n]:n==='@/components/orders/CustomQueueTerms'?load('components/orders/CustomQueueTerms.tsx'):n.startsWith('@/')?load(n.slice(2)+'.ts'):require(n),Date:TestDate,AbortController,setTimeout,clearTimeout,console});return m.exports;}
const Screen=load('src/features/checkout/MobileCheckoutScreen.tsx').MobileCheckoutScreen;
const tick=()=>new Promise(r=>setImmediate(r));
const render=async(q,customBag=true,stored=null)=>{fixture=q;pending=stored;bagRows=customBag?[{sessionId:custom.lineId,sourceTitle:custom.name,currency:'NGN',priceSummary:{},isPriceLockExpired:false}]:[];let screen;await act(async()=>{screen=Renderer.create(React.createElement(Screen));await tick()});await act(async()=>{screen.root.findByType('DeliveryAddressBook').props.onSelect(address);await tick()});return screen;};
const checkbox=(screen,label)=>screen.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label);
const click=async(node)=>act(async()=>{node.props.onPress();await tick()});
const submit=screen=>screen.root.findAllByType('Button').find(b=>b.props.testID==='mobile-checkout-submit');
const acceptBase=async screen=>{for(const label of ['Accept Payment Policy','Accept payment processing fee']){const box=checkbox(screen,label);if(!box.props.accessibilityState.checked)await click(box);}};
const close=screen=>act(async()=>screen.unmount());
const makeGate=()=>{let enter,release;const entered=new Promise(r=>enter=r),wait=new Promise(r=>release=r);return{entered,enter,wait,release};};
const nextUser={...user,id:'second-buyer-fixture',email:'second@example.invalid'};
const switchActor=async screen=>{sessionScope+=1;await act(async()=>{auth.status='unauthenticated';auth.user=null;screen.update(React.createElement(Screen));await tick()});await act(async()=>{auth.status='authenticated';auth.user=nextUser;screen.update(React.createElement(Screen));await tick()});};
const begin=async screen=>{await act(async()=>{submit(screen).props.onPress();await tick()});};
const start=async()=>{auth.status='authenticated';auth.user=user;const screen=await render(quote(undefined,[standard]),false);await acceptBase(screen);assert.equal(submit(screen).props.disabled,false);return screen;};
(async()=>{
 let screen=await start();
 loadGate=makeGate();const delayedLoad=loadGate;
 await begin(screen);await delayedLoad.entered;
 await switchActor(screen);await act(async()=>{delayedLoad.release();await tick()});
 assert.equal(requests.length,0,'actor change during pending lookup cannot initialize under new auth');
 assert.equal(saves.length,0,'stale pending lookup cannot start a write');
 assert.equal(routes.length,0);await close(screen);

 screen=await start();
 await act(async()=>{screen.root.findByType('SavedPaymentMethods').props.onSelect('saved-card-fixture');await tick()});
 await acceptBase(screen);
 validateGate=makeGate();const delayedValidation=validateGate;
 await begin(screen);await delayedValidation.entered;
 assert.equal(saves.length,1,'valid actor wrote submitting record before card validation');
 await switchActor(screen);await act(async()=>{delayedValidation.release();await tick()});
 assert.equal(requests.length,0,'actor change during saved-card validation prevents initialize');
 assert.equal(saves.length,1);assert.equal(routes.length,0);await close(screen);

 screen=await start();
 initializeGate=makeGate();const delayedInitialization=initializeGate;
 await begin(screen);await delayedInitialization.entered;
 assert.equal(requests.length,1,'authorized actor started only one mocked request');
 assert.equal(saves.length,2,'submitting record only');
 const invalidateBefore=invalidations.length,refreshBefore=refreshes;
 await switchActor(screen);await act(async()=>{delayedInitialization.release();await tick()});
 assert.equal(saves.length,3,'old admitted reference saved only to exact original actor/intent');
 assert.equal(pending.userId,user.id);assert.equal(pending.phase,'SUBMITTED');
 assert.equal(routes.length,0,'old response must not navigate payment');
 assert.equal(invalidations.length,invalidateBefore);assert.equal(refreshes,refreshBefore);
 await close(screen);

 screen=await start();
 loadGate=makeGate();const transportLoad=loadGate;
 const beforeTransportLoadRequests=requests.length,beforeTransportLoadSaves=saves.length;
 await begin(screen);await transportLoad.entered;
 sessionScope+=1; // synchronous AuthContext transition before React commit
 await act(async()=>{transportLoad.release();await tick()});
 assert.equal(requests.length,beforeTransportLoadRequests);
 assert.equal(saves.length,beforeTransportLoadSaves);
 assert.equal(routes.length,0);await close(screen);

 screen=await start();
 initializeGate=makeGate();const transportResponse=initializeGate;
 await begin(screen);await transportResponse.entered;
 const beforeTransportResponseSaves=saves.length,beforeTransportResponseRoutes=routes.length;
 sessionScope+=1; // no renderer update: actual transport scope has changed
 await act(async()=>{transportResponse.release();await tick()});
 assert.equal(saves.length,beforeTransportResponseSaves+1,'transport switch preserves exact admitted receipt without navigation');
 assert.equal(pending.userId,user.id);
 assert.equal(routes.length,beforeTransportResponseRoutes);
 await close(screen);

 screen=await start();
 initializeGate=makeGate();const expiryResponse=initializeGate;
 await begin(screen);await expiryResponse.entered;
 const beforeExpirySaves=saves.length,beforeExpiryRoutes=routes.length;
 clockOffset=700000; // quote expired after a valid initialization request
 await act(async()=>{expiryResponse.release();await tick()});
 assert.equal(saves.length,beforeExpirySaves+1,'same-actor admitted reference is persisted despite later quote expiry');
 assert.equal(saves.at(-1).phase,'SUBMITTED');
 assert.equal(routes.length,beforeExpiryRoutes+1,'same actor can recover the successful attempt');
 assert.equal(routes.at(-1).params.statusOnly,'1');assert(!('open' in routes.at(-1).params));
 clockOffset=0;await close(screen);

 screen=await start();
 initializeGate=makeGate();const superseded=initializeGate;
 await begin(screen);await superseded.entered;
 const newer={...pending,idempotencyKey:'newer-same-owner-intent'};
 pending=newer; // simulate newer same-owner checkout stored by another screen
 const beforeSupersededSaves=saves.length,beforeSupersededRoutes=routes.length,beforeSupersededInvalidations=invalidations.length;
 await act(async()=>{superseded.release();await tick()});
 assert.equal(pending.idempotencyKey,newer.idempotencyKey);
 assert.equal(saves.length,beforeSupersededSaves);
 assert.equal(routes.length,beforeSupersededRoutes);
 assert.equal(invalidations.length,beforeSupersededInvalidations);
 assert.match(JSON.stringify(screen.toJSON()),/newer checkout is in progress/i);
 await close(screen);
 screen=await start();
 const beforeRetryRequests=requests.length,beforeRetryRoutes=routes.length;
 failNetworkOnce=true;await begin(screen);
 assert.equal(requests.length,beforeRetryRequests+1);assert.equal(routes.length,beforeRetryRoutes);
 const retryKey=requests.at(-1).idempotencyKey;assert.equal(pending.phase,'SUBMITTING');
 await begin(screen);assert.equal(requests.length,beforeRetryRequests+2);assert.equal(requests.at(-1).idempotencyKey,retryKey);
 assert.equal(routes.at(-1).params.statusOnly,'1');assert(!('open' in routes.at(-1).params));await close(screen);
 // Fresh local intent may be a server-side existing attempt. Only explicit new marker permits hosted opening.
 for(const marker of [true,'missing','malformed']){
  screen=await start();const oldRequests=requests.length,oldRoutes=routes.length;
  serverReuse=marker;await begin(screen);assert.equal(requests.length,oldRequests+1);assert.equal(routes.length,oldRoutes+1);
  assert.equal(pending.phase,'SUBMITTED');assert.equal(routes.at(-1).params.statusOnly,'1');assert(!('open' in routes.at(-1).params));await close(screen);
 }
 // Newly admitted but uncertain or malformed action must never auto open a stale hosted URL.
 for(const action of [{type:'PENDING_CONFIRMATION'},{type:'INLINE_POPUP',status:'PROCESSING'},{type:'REDIRECT',url:'https://not-provider.invalid/fixture'}]){
  screen=await start();const oldRoutes=routes.length;serverReuse=false;serverAction=action;await begin(screen);
  assert.equal(routes.length,oldRoutes+1);assert.equal(routes.at(-1).params.statusOnly,'1');assert(!('open' in routes.at(-1).params));await close(screen);
 }
 // A→B→A material transition after ambiguous initialization cannot resurrect the old token.
 screen=await start();const beforeChangedRequests=requests.length,beforeChangedSaves=saves.length;
 failNetworkOnce=true;await begin(screen);assert.equal(requests.length,beforeChangedRequests+1);
 const oldUnknown={...pending};assert(oldUnknown.intentFingerprint);
 await act(async()=>{screen.root.findByType('DeliveryAddressBook').props.onSelect({...address,street:'Changed fixture street'});await tick()});await acceptBase(screen);
 await act(async()=>{screen.root.findByType('DeliveryAddressBook').props.onSelect(address);await tick()});await acceptBase(screen);
 await begin(screen);assert.equal(requests.length,beforeChangedRequests+1);assert.equal(saves.length,beforeChangedSaves+1);assert.equal(pending.intentFingerprint,oldUnknown.intentFingerprint);assert.equal(pending.idempotencyKey,oldUnknown.idempotencyKey);
 assert.match(JSON.stringify(screen.toJSON()),/previous checkout may already be admitted/i);
 await close(screen);
 // Same-session changed quote/bag after unknown admission is recovery-only too.
 screen=await start();const beforeBagRequests=requests.length,beforeBagSaves=saves.length;
 failNetworkOnce=true;await begin(screen);const oldBagIntent={...pending};
 fixture={...quote(undefined,[standard]),quotedAt:new Date(now+1000).toISOString(),expiresAt:new Date(now+601000).toISOString()};
 await click(screen.root.findAllByType('Button').find(b=>b.props.title==='Refresh bag'));await acceptBase(screen);
 await begin(screen);assert.equal(requests.length,beforeBagRequests+1);assert.equal(saves.length,beforeBagSaves+1);assert.equal(pending.idempotencyKey,oldBagIntent.idempotencyKey);assert.equal(pending.intentFingerprint,oldBagIntent.intentFingerprint);
 await close(screen);
 auth.status='authenticated';auth.user=user;
 const beforeLegacyRequests=requests.length,beforeLegacySaves=saves.length;
 screen=await render(quote(undefined,[standard]),false,{phase:'SUBMITTING',reference:null,gateway:null,idempotencyKey:'legacy-unknown',sessionFence:null,intentFingerprint:null,userId:user.id,startedAt:new Date().toISOString()});
 await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await click(submit(screen));
 assert.equal(requests.length,beforeLegacyRequests);assert.equal(saves.length,beforeLegacySaves);assert.equal(pending.idempotencyKey,'legacy-unknown');
 await click(screen.root.findAllByType('Button').find(b=>b.props.title==='Check payment status'));assert.equal(routes.at(-1),'/payment-history');
 await close(screen);
 auth.status='authenticated';auth.user=user;
 const beforeRecoveryRequests=requests.length,beforeRecoverySaves=saves.length,beforeRecoveryRoutes=routes.length;
 screen=await render(quote(undefined,[standard]),false,{phase:'SUBMITTED',reference:'prior-ref',gateway:'PAYSTACK',idempotencyKey:'prior-key',sessionFence:'old-session',intentFingerprint:'old-opaque',userId:user.id,startedAt:new Date().toISOString()});
 await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await click(submit(screen));
 assert.equal(requests.length,beforeRecoveryRequests);assert.equal(saves.length,beforeRecoverySaves);
 assert.equal(routes.length,beforeRecoveryRoutes+1);assert.equal(routes.at(-1).params.statusOnly,'1');assert.equal(routes.at(-1).params.reference,'prior-ref');
 await close(screen);
 console.log('Mounted native checkout stale actor fence: delayed storage load, saved-card validation, and initialization completion cannot start/navigate under a different actor; exact admitted reference retained for original actor only. Transport-scope and post-admission expiry guards also passed. All requests mocked.');
})().catch(e=>{console.error(e);process.exitCode=1;});
