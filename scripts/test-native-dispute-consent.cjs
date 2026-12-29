const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');

global.IS_REACT_ACT_ENVIRONMENT = true;
let order, answer, mutations = 0;
const requests = [], successes = [], errors = [];
const noop = () => {};
const mock = {
  react: React,
  'react-native': { ScrollView:'ScrollView', View:'View', Pressable:'Pressable', StyleSheet:{create:x=>x} },
  'expo-router': { router:{}, useLocalSearchParams:()=>({orderId:'custom-consent-fixture',kind:'CUSTOM'}) },
  'react-native-safe-area-context': { SafeAreaView:'View', useSafeAreaInsets:()=>({top:0,bottom:0}) },
  '@/src/cache': { useCachedQuery:()=>({data:order,refetch:noop,mutate:update=>{mutations++;order=update(order);}}),cachePolicies:{} },
  '@/src/query/queryKeys': { queryKeys:{orders:{detail:noop}} },
  '@/src/auth/AuthContext': { useAuth:()=>({status:'authenticated',user:{id:'fixture-buyer'}}) },
  '@/src/toast/ToastContext': { useToast:()=>({success:message=>successes.push(message),error:message=>errors.push(message)}) },
  '@/src/theme/ThemeProvider': { useTheme:()=>({theme:{colors:{}}}) },
  '@/src/styles/tokens': { tokens:{spacing:{},radius:{},color:{},elevation:{sm:{}},scrim:noop} },
  '@/src/features/orders/buyerCustomLifecycle': { buyerCustomLifecycle:noop },
  '@/src/features/orders/useOrderQueueRefresh': { useOrderQueueRefresh:noop },
  '@/src/features/sizing/measurementCatalog': { formatMeasurementLabel:key=>key },
  '@/src/utils/money': { formatMoney:String },
  '@/src/utils/sizeRecommendation': { readRecommendationSnapshot:noop },
  '@/components/ui/AppBottomSheet': { AppBottomSheet:({visible,children})=>visible?React.createElement('BottomSheet',null,children):null },
  '@/src/api/BuyerOrdersApi': { BuyerOrdersApi:{respondToDisputeProposal:(...args)=>{requests.push(args);return answer(...args);}} },
};
function load(relative){
  const source=fs.readFileSync(path.join(__dirname,'..',relative),'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
  const target={exports:{}};
  const mockRequire=name=>mock[name]??new Proxy({}, {get:(_,key)=>String(key)});
  new Function('module','exports','require',js)(target,target.exports,mockRequire);
  return target.exports;
}
mock['@/components/orders/OrderAttentionPanel']=load('components/orders/OrderAttentionPanel.tsx');
const Screen=load('app/orders/[orderId].tsx').default;
const date='2026-12-29T10:00:00Z';
const base={id:'custom-consent-fixture',kind:'CUSTOM',title:'Synthetic consent order',status:'IN_PRODUCTION',paymentStatus:'PAID',
  amount:1,currency:'NGN',brandName:'Maker',extensionRequests:[],timelineEvents:[],disputes:[],delayDispute:{},
  schedule:{promisedDeliveryAt:date,originalPromisedDeliveryAt:date},measurementCount:0,measurementSnapshot:{}};
const proposal={consentBy:'BUYER',resolution:'MEDIATED_EXTENSION',extraDays:1,note:'Synthetic extra day',buyerConsentAt:null,buyerDeclinedAt:null};
const dispute={id:'consent-fixture-dispute',status:'AWAITING_PARTY_CONSENT',proposal};
const fixture=(entry=dispute)=>({...base,disputes:[entry]});
const buttons=(view,title)=>view.root.findAllByType('Button').filter(button=>button.props.title===title);
const attention=view=>view.root.findAllByType('Pressable').filter(row=>String(row.props.accessibilityLabel).includes('A way to settle this'));
const strings=view=>{
  const out=[];
  const visit=node=>{if(typeof node==='string')out.push(node);else if(Array.isArray(node))node.forEach(visit);else if(node)visit(node.children);};
  visit(view.toJSON());return out.join(' ');
};
async function open(view){
  assert.equal(attention(view).length,1);
  await act(async()=>{attention(view)[0].props.onPress();});
  assert.equal(buttons(view,'Yes, that works').length,1);
  assert.equal(buttons(view,'No — keep looking at it').length,1);
  assert.match(strings(view),/Saying no does not close your dispute/);
}
async function mount(data){
  order=data;
  let view;
  await act(async()=>{view=create(React.createElement(Screen));});
  return view;
}
async function main(){
  const priorFetch=global.fetch;
  global.fetch=()=>{throw new Error('External transport forbidden in native consent fixture');};
  let view;
  try{
    for(const denied of [
      {...dispute,proposal:{...proposal,consentBy:'BRAND'}},
      {...dispute,proposal:{...proposal,buyerConsentAt:date}},
      {...dispute,proposal:{...proposal,buyerDeclinedAt:date}},
      {...dispute,status:'RESOLVED'},
    ]){
      view=await mount(fixture(denied));
      assert.equal(attention(view).length,0);
      assert.equal(buttons(view,'No — keep looking at it').length,0);
      await act(async()=>view.unmount());
      view=null;
    }
    assert.equal(requests.length,0);
    const before=fixture();
    view=await mount(before);
    await open(view);
    let resolve;
    answer=()=>new Promise(done=>{resolve=done;});
    await act(async()=>{buttons(view,'No — keep looking at it')[0].props.onPress();});
    assert.deepEqual(requests,[[before.id,dispute.id,false]]);
    assert.equal(mutations,0);
    assert.equal(order,before);
    assert.equal(order.disputes[0].status,'AWAITING_PARTY_CONSENT');
    const declined={...before,disputes:[{...dispute,status:'ADMIN_REVIEW',proposal:{...proposal,buyerDeclinedAt:date}}]};
    await act(async()=>{resolve(declined);});
    assert.equal(order,declined);
    assert.equal(mutations,1);
    assert.equal(order.schedule.promisedDeliveryAt,date);
    assert.equal(order.schedule.originalPromisedDeliveryAt,date);
    assert.equal(order.disputes[0].status,'ADMIN_REVIEW');
    assert.equal(attention(view).length,0);
    assert.equal(successes.length,1);
    await act(async()=>view.unmount());view=null;

    // BOTH still requires the shopper. A failed response must not dismiss or mutate the proposal.
    const both=fixture({...dispute,proposal:{...proposal,consentBy:'BOTH'}});
    view=await mount(both);
    await open(view);
    answer=async()=>{throw new Error('Synthetic interrupted response');};
    await act(async()=>{buttons(view,'No — keep looking at it')[0].props.onPress();});
    assert.deepEqual(requests,[[before.id,dispute.id,false],[both.id,dispute.id,false]]);
    assert.equal(order,both);
    assert.equal(mutations,1);
    assert.equal(errors.length,1);
    await open(view);
    await act(async()=>view.unmount());view=null;
    // A BOTH proposal must record only the buyer's answer while the maker is still pending.
    const accepting=fixture({...dispute,proposal:{...proposal,consentBy:'BOTH',brandConsentAt:null}});
    view=await mount(accepting);
    await open(view);
    let resolveAccept;
    answer=()=>new Promise(done=>{resolveAccept=done;});
    const requestCount=requests.length, mutationCount=mutations, successCount=successes.length;
    await act(async()=>{buttons(view,'Yes, that works')[0].props.onPress();});
    assert.deepEqual(requests.slice(requestCount),[[accepting.id,dispute.id,true]]);
    assert.equal(mutations,mutationCount);
    assert.equal(order,accepting);
    assert.equal(order.disputes[0].proposal.buyerConsentAt,null);
    // A repeat after the pending render must not issue another request, even if
    // an action callback is invoked directly while its Button is loading.
    for(const label of ['Yes, that works','No — keep looking at it']){
      await open(view);
      assert.equal(buttons(view,'Yes, that works')[0].props.loading,true);
      assert.equal(buttons(view,'No — keep looking at it')[0].props.loading,true);
      await act(async()=>{buttons(view,label)[0].props.onPress();});
      assert.deepEqual(requests.slice(requestCount),[[accepting.id,dispute.id,true]]);
      assert.equal(order,accepting);
      assert.equal(mutations,mutationCount);
    }
    const accepted={...accepting,disputes:[{...accepting.disputes[0],proposal:{
      ...accepting.disputes[0].proposal,buyerConsentAt:date,
    }}]};
    await act(async()=>{resolveAccept(accepted);});
    assert.equal(order,accepted);
    assert.equal(mutations,mutationCount+1);
    assert.equal(order.disputes[0].status,'AWAITING_PARTY_CONSENT');
    assert.equal(order.disputes[0].proposal.brandConsentAt,null);
    assert.equal(order.schedule.promisedDeliveryAt,date);
    assert.equal(order.schedule.originalPromisedDeliveryAt,date);
    assert.equal(attention(view).length,0);
    assert.equal(buttons(view,'Yes, that works').length,0);
    assert.equal(buttons(view,'No — keep looking at it').length,0);
    assert.deepEqual(successes.slice(successCount),['Agreed. We have told your maker.']);
    assert.equal(errors.length,1);
    assert.deepEqual(requests.slice(requestCount),[[accepting.id,dispute.id,true]]);
    await act(async()=>view.unmount());view=null;
    console.log('Mounted native shopper consent: exact decline and accept requests, authoritative responses, no optimistic mutation, pending repeat callbacks denied, failed response retained, ineligible proposals hidden.');
  }finally{
    if(view)await act(async()=>view.unmount());
    global.fetch=priorFetch;
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
