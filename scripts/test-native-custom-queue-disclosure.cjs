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
let sessionScope=1,loadGate=null,destinations=[],saves=[],fixture=quote(offer(1)),requests=[],routes=[],quoteReads=0,failOnce=false,pending=null,bagRows=[{sessionId:custom.lineId,sourceTitle:custom.name,currency:'NGN',priceSummary:{grandTotal:1000,queueJumpFee:200},isPriceLockExpired:false}];
const user={id:'buyer-fixture',firstName:'Demo',lastName:'Shopper',email:'test@example.invalid',phoneNumber:'+2348012345678'};
const address={id:'address-one',firstName:'Demo',lastName:'Shopper',contactEmail:user.email,phone:user.phoneNumber,street:'Fixture street',apartment:'',city:'Lagos',state:'Lagos',postalCode:'',country:'Nigeria'};
const auth={status:'authenticated',user};const count={combinedCount:2};const toast={info(){},error(){}};const theme={colors:{text:'black',bg:'white',surface:'white',surfaceAlt:'white',border:'gray',primarySoft:'purple'}};
const refreshGlobalBagCount=async()=>{};const proof={documentKey:'PAYMENT_POLICY',version:'test-policy-v1'};
const api={quoteUnified:async(_state,_signal,config,destination)=>{assert.equal(config?._authScope,sessionScope);destinations.push(destination);assert.equal(typeof destination?.street,'string');assert.equal(destination?.city,address.city);assert.equal(destination?.state,address.state);assert.equal(destination?.country,address.country);assert(!('phone' in destination)&&!('firstName' in destination));quoteReads++;return fixture;},initializeUnified:async(request,config)=>{assert.equal(config?._authScope,sessionScope);requests.push(request);if(failOnce){failOnce=false;fixture=quote(offer(2));throw {response:{status:409,data:{code:'CUSTOM_QUEUE_DISCLOSURE_REQUOTE_REQUIRED'}}};}return {reference:'synthetic-only',gateway:'PAYSTACK',checkoutSessionId:'fixture',reused:false,status:'REQUIRES_ACTION',nextAction:{type:'INLINE_POPUP'},authorizationUrl:'https://checkout.paystack.com/fixture'};},validateSavedCard:async(_data,config)=>{assert.equal(config?._authScope,sessionScope);return {sessionId:'fixture'};}};
let keySequence=0;
let composerPreview=async()=>({queueSummary:null}),composerRequests=[];
const mocks={
 '@/src/api/httpClient':{getApiSessionScope:()=>sessionScope},
 '@/src/features/bagging/useScopedStandardCart':{useScopedStandardCart:()=>({canCheckout:true,current:()=>true,blocked:false,error:null})},
 react:React,'react-native':{View:'View',ScrollView:'ScrollView',Pressable:'Pressable',StyleSheet:{create:v=>v,hairlineWidth:1}},'expo-router':{router:{replace:r=>routes.push(r)},Stack:{Screen:'StackScreen'}},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},
 '@/components/payments/SavedPaymentMethods':{SavedPaymentMethods:'SavedPaymentMethods'},'@/components/orders/CustomOrderPriceBreakdown':{CustomOrderPriceBreakdown:'CustomOrderPriceBreakdown'},'@/src/api/StoreApi':{MobileStoreApi:{listCustomBag:async()=>({items:bagRows}),previewCustomPrice:async request=>{composerRequests.push(request);return composerPreview(request);}}},'@/src/utils/mobileNavigation':{drillDownPush:r=>routes.push(r)},
 '@/components/ui/AppText':{AppText:'AppText'},'@/components/ui/Input':{Input:'Input'},'@/components/ui/MuseLoader':{MuseLoader:'MuseLoader'},'@/components/ui/ThemedSwitch':{ThemedSwitch:'ThemedSwitch'},'@/src/api/ProfileApi':{ProfileApi:{getSizeFit:async()=>({measurements:{}})}},'@/src/constants/bagging':{BAG_IT_LABEL:'Bag It'},'@/src/features/bagging/useMobileBagging':{useMobileBagging:()=>({addCustomOrder:async()=>{throw Error('No bag mutation allowed')},prepareBag:async()=>{},prepareSourceBag:async()=>{}})},'@/src/features/sizing/measurementCatalog':{formatMeasurementLabel:v=>v,getMeasurementHint:()=>null},'@/components/ui/AppBottomSheet':{AppBottomSheet:({visible,children,...props})=>visible?React.createElement('AppBottomSheet',props,children):null},'@/components/delivery/DeliveryAddressBook':{DeliveryAddressBook:'DeliveryAddressBook'},'@/components/ui/Button':{Button:'Button'},'@/components/currency/PriceEstimateText':{CurrencyChargeNote:'CurrencyChargeNote'},'@/components/ui/Card':{Card:'Card'},
 '@/src/api/PaymentApi':{paymentApi:api,approvedHostedPaymentUrl:value=>value==='https://checkout.paystack.com/fixture'?value:null,CHECKOUT_TOTAL_CHANGED:'CHECKOUT_TOTAL_CHANGED',createMobileCheckoutIdempotencyKey:()=>`synthetic-${++keySequence}`},'@/src/utils/money':{formatMoney:(n,c)=>`${c} ${n}`,currencySymbol:c=>`${c} `},'@/src/features/delivery/deliveryAddressBook':{displayNameOf:()=> 'Demo Shopper'},'@/src/auth/AuthContext':{useAuth:()=>auth},'@/src/query/queryClient':{queryClient:{invalidateQueries(){}}},'@/src/features/bagging/BagCountContext':{useBagCount:()=>({count,refreshGlobalBagCount})},
 '@/src/features/checkout/mobileCheckoutPending':{clearPendingMobileCheckout:async()=>{pending=null},isReusableCheckoutIntent:()=>false,loadPendingMobileCheckout:async()=>{if(loadGate){const gate=loadGate;loadGate=null;gate.enter();await gate.wait;}return pending;},savePendingMobileCheckout:async(v,stillCurrent=()=>true)=>{assert.equal(typeof stillCurrent,'function');assert(stillCurrent());saves.push(v);pending=v},PendingCheckoutStorageError:class extends Error{},PendingCheckoutIntentChangedError:class extends Error{}},'@/src/features/checkout/mobileCheckoutGate':{isMobileCheckoutEnabled:()=>true,getMobileCheckoutUnavailableMessage:()=>''},'@/src/styles/tokens':{tokens:{spacing:{lg:8,xl2:8,sm:6,md:8,xs:4},radius:{lg:10,sm:3}}},'@/src/theme/ThemeProvider':{useTheme:()=>({theme})},'@/src/toast/ToastContext':{useToast:()=>toast},'@/src/utils/navPerf':{navPerf:{screenMounted(){},firstVisibleUi(){},dataReady(){}}},'@/src/api/LegalApi':{LEGAL_PAYMENT_DOCUMENT_KEYS:['PAYMENT_POLICY'],getRequiredLegalAcceptances:async()=>[proof]},'@/src/utils/phoneNumber':{isEmptyPhone:()=>false,isValidPhone:()=>true,normalizePhoneToE164:v=>v}
};
const loaded=new Map();function load(file){if(loaded.has(file))return loaded.get(file).exports;const m={exports:{}};loaded.set(file,m);const text=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;vm.runInNewContext(text,{module:m,exports:m.exports,require:n=>n in mocks?mocks[n]:n==='@/components/orders/CustomQueueTerms'?load('components/orders/CustomQueueTerms.tsx'):n.startsWith('@/')?load(n.slice(2)+'.ts'):require(n),Date,AbortController,setTimeout,clearTimeout,console});return m.exports;}
const Screen=load('src/features/checkout/MobileCheckoutScreen.tsx').MobileCheckoutScreen;
const Composer=load('components/bagging/CustomBagSheet.tsx').default;
const model=load('src/features/checkout/customQueueDisclosure.ts');
const queueCopy=load('components/orders/CustomQueueTerms.tsx');
const expected=[{lineId:custom.lineId,currency:'NGN',lineTotalMinor:100000,jumpFeeMinor:20000}];
const tick=()=>new Promise(r=>setImmediate(r));
const render=async(q,customBag=true,bagPrice={grandTotal:1000,queueJumpFee:200},extraBagRows=[])=>{fixture=q;pending=null;bagRows=customBag?[{sessionId:custom.lineId,sourceTitle:custom.name,currency:'NGN',priceSummary:bagPrice,isPriceLockExpired:false},...extraBagRows]:[];let screen;await act(async()=>{screen=Renderer.create(React.createElement(Screen));await tick()});await act(async()=>{screen.root.findByType('DeliveryAddressBook').props.onSelect(address);await tick()});return screen;};
const checkbox=(screen,label)=>screen.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label);
const click=async(node)=>act(async()=>{node.props.onPress();await tick()});
const submit=screen=>screen.root.findAllByType('Button').find(b=>b.props.testID==='mobile-checkout-submit');
const acceptBase=async screen=>{for(const label of ['Accept Payment Policy','Accept payment processing fee']){const box=checkbox(screen,label);if(!box.props.accessibilityState.checked)await click(box);}};
const close=screen=>act(async()=>screen.unmount());
(async()=>{
 const composerProduct={id:'fixture-product',name:'Fixture custom item'},composerStatus={custom:{configurationId:'fixture-config',requiredMeasurementKeys:[]}};
 let composer;await act(async()=>{composer=Renderer.create(React.createElement(Composer,{visible:true,product:composerProduct,status:composerStatus,onClose(){},onCompleted(){throw Error('No bag mutation allowed')}}));await tick()});
 const pickAddress=async value=>act(async()=>{composer.root.findByType('DeliveryAddressBook').props.onSelect(value);await tick()});
 const composerSheet=()=>composer.root.findAllByType('AppBottomSheet').find(n=>n.props.doneLabel);
 const prioritySwitch=()=>composer.root.findAllByType('ThemedSwitch').find(n=>n.props.accessibilityLabel==='Add paid queue priority at 20 percent of garment subtotal');
 const composerSummary=availability=>({buyerOpenOrderCount:2,openOrderCount:9,counts:{PENDING:3,UP_NEXT:1},intakeAllowed:true,jumpAvailable:availability});
 const preview=(availability)=>({queueSummary:composerSummary(availability),checkoutIntentId:'fixture-held-price',priceLockExpiresAt:new Date(now+600000).toISOString(),quoteStatus:'PRICED'});
 const getPrice=async()=>act(async()=>{assert.equal(composerSheet().props.doneLabel,'Get price');composerSheet().props.onDone();await tick()});
 await pickAddress(address);assert.equal(prioritySwitch(),undefined);assert.doesNotMatch(JSON.stringify(composer.toJSON()),/Paid priority is not available/);
 composerPreview=async()=>preview(true);await getPrice();assert(prioritySwitch());assert.equal(prioritySwitch().props.value,false);assert.equal(composerSheet().props.doneLabel,'Bag It');
 await act(async()=>prioritySwitch().props.onValueChange(true));assert.equal(composerSheet().props.doneLabel,'Get price');assert.equal(prioritySwitch().props.value,true);
 let resolveOld;composerPreview=()=>new Promise(r=>{resolveOld=r});await getPrice();assert.equal(prioritySwitch(),undefined);assert.equal(composerRequests.at(-1).queueJumpSelected,true);
 await pickAddress({...address,id:'changed-address',street:'Changed synthetic street'});assert.equal(prioritySwitch(),undefined);
 await act(async()=>{resolveOld(preview(true));await tick()});assert.equal(prioritySwitch(),undefined);assert.equal(composerSheet().props.doneLabel,'Get price');
 composerPreview=async()=>preview(true);await getPrice();assert.equal(composerRequests.at(-1).queueJumpSelected,false);
 await act(async()=>prioritySwitch().props.onValueChange(true));composerPreview=async()=>{throw Error('Synthetic preview error')};await getPrice();assert.equal(prioritySwitch(),undefined);assert.equal(composerSheet().props.doneLabel,'Get price');assert.doesNotMatch(JSON.stringify(composer.toJSON()),/Paid priority is not available/);
 composerPreview=async()=>preview(true);await getPrice();assert.equal(composerRequests.at(-1).queueJumpSelected,false);
 await act(async()=>prioritySwitch().props.onValueChange(true));composerPreview=async()=>preview(false);await getPrice();assert.equal(prioritySwitch(),undefined);assert.equal(composerSheet().props.doneLabel,'Get price');assert.match(JSON.stringify(composer.toJSON()),/Paid priority is not available/);assert.match(JSON.stringify(composer.toJSON()),/Get a new price without priority/);
 composerPreview=async()=>preview(undefined);await getPrice();assert.equal(composerRequests.at(-1).queueJumpSelected,false);assert.equal(prioritySwitch(),undefined);assert.doesNotMatch(JSON.stringify(composer.toJSON()),/Paid priority is not available/);assert.match(JSON.stringify(composer.toJSON()),/Paid priority availability will be confirmed/);
 await close(composer);
 const transportCalls=[],transportModule={exports:{}};
 const actualApiCode=ts.transpileModule(fs.readFileSync(path.join(root,'src/api/PaymentApi.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 vm.runInNewContext(actualApiCode,{module:transportModule,exports:transportModule.exports,Date,Math,URL,require:n=>n==='@/src/features/checkout/customQueueDisclosure'?model:n==='@/src/api/httpClient'?{apiClient:{post:async(...args)=>{transportCalls.push(args);return {data:fixture};}}}:require(n)});
 const actualApi=transportModule.exports.paymentApi;
 const dest={street:'Fixture street',city:'Lagos',state:'Lagos',country:'Nigeria'};
 await actualApi.quoteUnified('Lagos',undefined,{_authScope:71},dest);
 assert.deepEqual(JSON.parse(JSON.stringify(transportCalls[0])),['/payment/quote-unified',{shippingState:'Lagos',customQueueDisclosureVersion:'CUSTOM_QUEUE_WAIT_V1',customQueueDisclosureDestination:dest},{_authScope:71}]);
 await actualApi.initializeUnified({idempotencyKey:'synthetic-exact-key',customQueueDisclosureAcceptance:{quoteId:offer(1).quoteId,version:offer(1).version,digest:offer(1).digest,accepted:true}},{_authScope:71});
 assert.equal(transportCalls[1][0],'/payment/initialize-unified');assert.equal(transportCalls[1][1].idempotencyKey,'synthetic-exact-key');assert.equal(transportCalls[1][2].headers['Idempotency-Key'],'synthetic-exact-key');assert.equal(transportCalls[1][2]._authScope,71);
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1)),expected).kind,'available');
 for(const bad of [{...expected[0],lineTotalMinor:99999},{...expected[0],jumpFeeMinor:0},{...expected[0],currency:'USD'}])assert.equal(model.parseCustomQueueDisclosure(quote(offer(1)),[bad]).kind,'invalid','exact local amount, priority fee and currency are bound');
 assert.equal(model.parseCustomQueueDisclosure(quote({...offer(1),lines:[{...line,lineId:'wrong'}]}),expected).kind,'invalid');
 assert.equal(model.parseCustomQueueDisclosure(quote({...offer(1),expiresAt:new Date(now-1).toISOString()}),expected).kind,'invalid');
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1),[{...custom,brandId:null},standard]),expected).kind,'invalid','real B242 old null brand projection must never be accepted');
 for(const changed of [{brandId:'other-brand'},{lineTotalMinor:100001},{lineTotal:1000.01},{queueJumpFeeMinor:19999},{prioritySelected:false},{quantity:2},{lineTotalMinor:undefined},{queueJumpFeeMinor:undefined},{prioritySelected:undefined}]){
  assert.equal(model.parseCustomQueueDisclosure(quote(offer(1),[{...custom,...changed},standard]),expected).kind,'invalid',JSON.stringify(changed));
 }
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1)),expected).kind,'available');
 const acceptedKey=model.customQueueAcceptanceKey(model.parseCustomQueueDisclosure(quote(offer(1)),expected),['context']);
 for(const changedOffer of [offer(1,false),{...offer(1),expiresAt:new Date(now+500000).toISOString()},{...offer(1),terms:{...terms,waitingDays:43}},{...offer(1),lines:[{...line,waitingCount:4}]}]){
  const changedState=model.parseCustomQueueDisclosure(quote(changedOffer),expected);assert.equal(changedState.kind,'available');
  const changedKey=model.customQueueAcceptanceKey(changedState,['context']);assert.notEqual(changedKey,acceptedKey);assert.equal(model.customQueueAcceptance(changedState,acceptedKey,changedKey),undefined);
 }
 for(const changed of [{paidJumpOptional:false},{shopperCancellationProcessingFeeRefunded:true},{companyCausedPaymentRecoverySeparatePolicy:false},{paidJumpOptional:undefined}]){assert.equal(model.parseCustomQueueDisclosure(quote({...offer(1),terms:{...terms,...changed}}),expected).kind,'invalid','explicit fee policy evidence required');}
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1)),[{...expected[0],lineId:'different-session'}]).kind,'invalid');
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1)),[expected[0],expected[0]]).kind,'invalid');
 assert.equal(model.parseCustomQueueDisclosure(quote(undefined,[standard]),expected).kind,'invalid','legacy reply cannot silently omit a known custom request');
 assert.equal(model.parseCustomQueueDisclosure(quote(undefined),expected).kind,'invalid','modern custom quote must explicitly disclose V1');
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1,false)),expected).kind,'available','modern required:false still has explicit quote-bound consent');
 assert.equal(model.parseCustomQueueDisclosure(quote({status:'UNAVAILABLE',required:false,reason:'QUEUE_ADVISORY_UNAVAILABLE'}),expected).kind,'unavailable');
 assert.equal(model.parseCustomQueueDisclosure(quote(undefined,[standard]),[]).kind,'absent');
 assert.equal(model.parseCustomQueueDisclosure(quote(offer(1,false),[standard]),expected).kind,'invalid','flag-off cannot hide a custom request');
 assert.equal(model.parseCustomQueueDisclosure(quote(null),expected).kind,'invalid','explicit null is not legacy');
 assert.equal(model.parseCustomQueueDisclosure({...quote(offer(1)),expiresAt:new Date(now-1).toISOString()},expected).kind,'invalid');
 assert.equal(model.parseCustomQueueDisclosure(quote({...offer(1),expiresAt:new Date(now+600001).toISOString()}),expected).kind,'invalid','disclosure cannot outlive checkout quote');
 assert.equal(model.parseCustomQueueDisclosure({...quote(offer(1)),items:null},expected).kind,'invalid');
 assert.equal(model.queueMinorToMajor(1234,'XOF'),1234);assert.equal(model.queueMinorToMajor(1234,'BHD'),1.234);assert.equal(model.queueMinorToMajor(1234,'NGN'),12.34);
 const bhd={...quote(offer(1),[{...custom,lineTotal:1.234,lineTotalMinor:1234,queueJumpFeeMinor:200},standard]),currency:'BHD',customSubtotal:1.234,grandTotal:401.234,grandTotalMinor:401234,customQueueDisclosure:{...offer(1),lines:[{...line,lineTotalMinor:1234,jumpFeeMinor:200,currency:'BHD'}]}};
 assert.equal(model.parseCustomQueueDisclosure(bhd,[{lineId:custom.lineId,currency:'BHD',lineTotalMinor:1234,jumpFeeMinor:200}]).kind,'available');

 let screen=await render(quote(offer(1)));const oldReads=quoteReads;
 const ui=JSON.stringify(screen.toJSON());assert.match(ui,/The brand has 3 orders waiting/);assert.doesNotMatch(ui,/orders ahead/);assert.match(ui,/Fixture brand/);assert.match(ui,/Waiting expected/);assert.match(ui,/Up Next is protected/);assert.match(ui,/queue position and delivery dates are not guaranteed/);assert.match(ui,/Priority fee:/);assert.match(ui,/NGN 200/);assert.match(ui,/42/);assert.match(ui,/Paid queue jump is optional/);assert.match(ui,/payment processing fee is not refunded/);assert.match(ui,/Company-caused or stuck-payment/);assert.doesNotMatch(ui,/Other brand ·/);
 const readMore=()=>screen.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel==='Read more about custom-order waiting terms');
 assert.equal(readMore().props.accessibilityRole,'button');assert.equal(readMore().props.style.minHeight,44);
 await click(readMore());let help=screen.root.findByType('AppBottomSheet');let helpJson=JSON.stringify(help.findAllByType('AppText').map(n=>n.props.children));
 assert.equal(help.props.title,'How the queue works');assert.equal(help.props.closeButtonStyle,'icon');assert.match(helpJson,/possible stages, not a guaranteed queue position/);assert.match(helpJson,/Pending/);assert.match(helpJson,/Up Next/);assert.match(helpJson,/Active/);assert.doesNotMatch(helpJson,/Read more/);assert.match(helpJson,/enter Active directly/);assert.match(helpJson,/extends waiting by 42 days/);assert.match(helpJson,/Delivery is refunded 100%/);assert.match(helpJson,/cannot jump Up Next/);assert.match(ui,/Payment processing fee is shown before payment/);
 assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);
 await click(help.findAllByType('Pressable').find(n=>n.props.accessibilityLabel==='Close queue information'));assert.equal(screen.root.findAllByType('AppBottomSheet').length,0);
 await click(readMore());help=screen.root.findByType('AppBottomSheet');await act(async()=>help.props.onClose());assert.equal(screen.root.findAllByType('AppBottomSheet').length,0);
 assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);
 assert.match(queueCopy.composerQueueAdvisory({counts:{PENDING:2,UP_NEXT:1}}),/3 orders are currently waiting/);
 assert.match(queueCopy.composerQueueAdvisory({counts:{PENDING:0,UP_NEXT:0}}),/Confirm current queue availability at checkout/);
 assert.match(queueCopy.composerQueueAdvisory(null),/Confirm current queue availability at checkout/);
 assert.equal(queueCopy.buyerQueueOpenCount({buyerOpenOrderCount:0,openOrderCount:8}),0);
 assert.equal(queueCopy.buyerQueueOpenCount({openOrderCount:2}),2);
 assert.equal(queueCopy.buyerQueueOpenCount({buyerOpenOrderCount:-1,openOrderCount:8}),null);
 assert.equal(queueCopy.composerPriorityAvailability(null),'unknown');assert.equal(queueCopy.composerPriorityAvailability({}),'unknown');assert.equal(queueCopy.composerPriorityAvailability({jumpAvailable:false}),'unavailable');assert.equal(queueCopy.composerPriorityAvailability({jumpAvailable:true}),'available');
 assert.match(queueCopy.checkoutQueueAdvisory({...line,waitingCount:0},2),/insufficient production slots for all requests/);assert.doesNotMatch(queueCopy.checkoutQueueAdvisory({...line,waitingCount:0},2),/no available production slot/);assert.match(queueCopy.checkoutQueueAdvisory({...line,waitingCount:1},2),/The brand has 1 order waiting/);
 await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await click(submit(screen));assert.equal(requests.length,0);
 await click(checkbox(screen,'Accept custom-order waiting terms'));assert.equal(submit(screen).props.disabled,false);
 failOnce=true;await click(submit(screen));assert.equal(requests.length,1);assert.equal(routes.length,0);assert(quoteReads>oldReads);assert.deepEqual(JSON.parse(JSON.stringify(requests[0].customQueueDisclosureAcceptance)),{quoteId:offer(1).quoteId,version:offer(1).version,digest:offer(1).digest,accepted:true});
 assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);assert.equal(submit(screen).props.disabled,true);
 await acceptBase(screen);await click(checkbox(screen,'Accept custom-order waiting terms'));await click(submit(screen));assert.equal(requests.length,2);assert.equal(requests[1].customQueueDisclosureAcceptance.quoteId,offer(2).quoteId);assert.equal(routes.length,1);assert.equal(routes.at(-1).params.open,'1');assert(!('statusOnly' in routes.at(-1).params));await close(screen);
 screen=await render(quote({...offer(1),lines:[{...line,waitingCount:0}]}));assert.match(JSON.stringify(screen.toJSON()),/no available production slot/);assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);await close(screen);
 const secondCustom={...custom,lineId:'session-two',name:'Second fixture garment'};
 const groupQuote={...quote({...offer(1),lines:[{...line,waitingCount:0},{...line,lineId:secondCustom.lineId,waitingCount:0}]},[custom,secondCustom,standard]),customSubtotal:2000,subtotal:2400,grandTotal:2400,grandTotalMinor:240000};
 count.combinedCount=3;screen=await render(groupQuote,true,{grandTotal:1000,queueJumpFee:200},[{sessionId:secondCustom.lineId,sourceTitle:secondCustom.name,currency:'NGN',priceSummary:{grandTotal:1000,queueJumpFee:200},isPriceLockExpired:false}]);
 const groupUI=JSON.stringify(screen.toJSON());assert.match(groupUI,/insufficient production slots for all requests/);assert.doesNotMatch(groupUI,/no available production slot/);assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);await close(screen);count.combinedCount=2;
 screen=await render(quote(offer(1,false)));await acceptBase(screen);assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);assert.equal(submit(screen).props.disabled,true);await click(submit(screen));assert.equal(requests.length,2);await click(checkbox(screen,'Accept custom-order waiting terms'));await click(submit(screen));assert.equal(requests.length,3);assert.equal(requests[2].customQueueDisclosureAcceptance.quoteId,offer(1,false).quoteId);await close(screen);
 screen=await render(quote({status:'UNAVAILABLE',required:true,reason:'QUEUE_ADVISORY_UNAVAILABLE'}));await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await click(submit(screen));assert.equal(requests.length,3);await close(screen);
 screen=await render(quote({status:'UNAVAILABLE',required:false,reason:'QUEUE_ADVISORY_UNAVAILABLE'}));await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);assert.equal(checkbox(screen,'Accept custom-order waiting terms'),undefined);await click(submit(screen));assert.equal(requests.length,3);await close(screen);
 screen=await render(quote(offer(1)));await acceptBase(screen);await click(checkbox(screen,'Accept custom-order waiting terms'));assert.equal(submit(screen).props.disabled,false);
 fixture=quote({...offer(1),digest:'3'.repeat(64)});
 const readBeforeAddress=quoteReads;
 await act(async()=>{screen.root.findByType('DeliveryAddressBook').props.onSelect({...address,street:'Changed fixture street'});await tick()});
 assert(quoteReads>readBeforeAddress);assert.equal(destinations.at(-1).street,'Changed fixture street');
 assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);assert.equal(submit(screen).props.disabled,true);
 await click(screen.root.findAllByType('Button').find(b=>b.props.title==='Refresh bag'));
 assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);assert.equal(submit(screen).props.disabled,true);await close(screen);
 screen=await render(quote({...offer(1),paymentPolicyVersion:'unavailable-policy'}));await acceptBase(screen);assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.disabled,true);assert.equal(submit(screen).props.disabled,true);await close(screen);
 screen=await render(quote({...offer(1),digest:'wrong'}));await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await close(screen);
 for(const wrong of [quote(offer(1),[{...custom,brandId:null},standard]),quote(offer(1),[{...custom,lineTotalMinor:99999},standard]),quote(null),quote(undefined),quote(undefined,[standard]),quote(offer(1,false),[standard])]){
  screen=await render(wrong);await acceptBase(screen);assert.equal(submit(screen).props.disabled,true);await click(submit(screen));assert.equal(requests.length,3);assert.match(JSON.stringify(screen.toJSON()),/waiting terms unavailable/);await close(screen);
 }

 screen=await render(quote(undefined,[standard]),false);await acceptBase(screen);assert.equal(checkbox(screen,'Accept custom-order waiting terms'),undefined);assert.equal(submit(screen).props.disabled,false);await click(submit(screen));assert.equal(requests.length,4);assert(!('customQueueDisclosureAcceptance' in requests[3]));await close(screen);

 const availableCustom={...custom,queueJumpFeeMinor:0,prioritySelected:false};
 const capacityAvailable={...offer(4),lines:[{...line,advisory:'CAPACITY_AVAILABLE_NOW',protectedUpNext:false,waitingCount:0,prioritySelected:false,priorityAvailable:false,jumpFeeMinor:0}]};
 screen=await render(quote(capacityAvailable,[availableCustom,standard]),true,{grandTotal:1000,queueJumpFee:0});await acceptBase(screen);
 assert.match(JSON.stringify(screen.toJSON()),/Capacity appears available now/i);
 assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);
 assert.equal(submit(screen).props.disabled,true);await click(submit(screen));assert.equal(requests.length,4);
 await click(checkbox(screen,'Accept custom-order waiting terms'));assert.equal(submit(screen).props.disabled,false);
 await click(submit(screen));assert.equal(requests.length,5);
 assert.equal(requests[4].customQueueDisclosureAcceptance.quoteId,capacityAvailable.quoteId);
 assert.equal(requests[4].customQueueDisclosureAcceptance.digest,capacityAvailable.digest);await close(screen);

 screen=await render(quote(offer(1)),true,{grandTotal:999,queueJumpFee:200});await acceptBase(screen);
 assert.equal(submit(screen).props.disabled,true);await click(submit(screen));assert.equal(requests.length,5);await close(screen);
 // Same actor refresh while the old consent waits on a secure-storage read.
 screen=await render(quote(offer(1)));await acceptBase(screen);await click(checkbox(screen,'Accept custom-order waiting terms'));
 let release,enter;const wait=new Promise(r=>release=r),entered=new Promise(r=>enter=r);loadGate={enter,wait};
 await act(async()=>{submit(screen).props.onPress();await tick()});await entered;
 fixture=quote(offer(3));await click(screen.root.findAllByType('Button').find(b=>b.props.title==='Refresh bag'));
 await act(async()=>{release();await tick()});
 assert.equal(requests.length,5,'old acknowledged quote must not initialize after same actor refresh');
 assert.equal(checkbox(screen,'Accept custom-order waiting terms').props.accessibilityState.checked,false);
 await close(screen);
 console.log('Native mounted checkout: exact mixed-line advisory, explicit consent in both enforcement modes, both UNAVAILABLE states block, typed 409 refresh and uncheck, malformed/expired/unavailable fail closed, legacy standard unaffected. Synthetic calls only.');
})().catch(e=>{console.error(e);process.exitCode=1});
