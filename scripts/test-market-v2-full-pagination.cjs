const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const sourceDir = path.resolve(__dirname, '../src/features/market/v2');
function loadTs(name, requireStub = () => ({})) {
  const source = fs.readFileSync(path.join(sourceDir, name + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(module, module.exports, requireStub);
  return module.exports;
}
const contract = loadTs('marketV2Contract');
const { MarketV2ListController } = loadTs('marketV2List', () => contract);
const piece = (n) => ({ id: String(n), entityType: 'PRODUCT' });
const page = (items, nextCursor) => ({
  items, nextCursor, hasNextPage: nextCursor !== null, reanchored: false,
  effectiveSort: 'price_asc', availableSorts: ['price_asc'], facets: null,
});
const controllerWith = (fetch) => new MarketV2ListController({
  fetch, now: () => 1, guestSession: () => 'fixture-session', sessionEpoch: () => 1, includeFacets: true, limit: 40,
});

test('full catalogue continues beyond the former cap without duplicates or losing filters and sort', async () => {
  const filters = { audience: ['WOMEN'], price: { min: 10, max: 50000 } };
  const requests = [];
  const controller = controllerWith(async (request) => {
    requests.push(request);
    assert.deepEqual(request.filters, filters);
    assert.equal(request.sort, 'price_asc');
    assert.equal(request.guestSession, 'fixture-session');
    const index = Number(request.cursor ?? 0);
    const items = Array.from({ length: 40 }, (_, offset) => piece(index * 40 + offset));
    if (index) items.unshift(piece(index * 40 - 1));
    return page(items, index < 13 ? String(index + 1) : null);
  });
  await controller.load(filters, 'price_asc');
  for (let i = 0; i < 13; i++) {
    assert.equal(controller.getState().hasNextPage, true);
    await controller.more();
  }
  assert.equal(requests.length, 14);
  assert.equal(controller.getState().items.length, 560);
  assert.equal(new Set(controller.getState().items.map((item) => item.id)).size, 560);
  assert.equal(controller.getState().items.at(-1).id, '559');
  assert.equal(controller.getState().hasNextPage, false);
  await controller.more();
  assert.equal(requests.length, 14);
});

test('a repeated cursor stops only the malformed continuation and keeps accepted items', async () => {
  let requests = 0;
  const controller = controllerWith(async () => page([piece(++requests)], 'repeated'));
  await controller.load({}, null);
  await controller.more();
  assert.equal(controller.getState().hasNextPage, false);
  assert.equal(controller.getState().moreError.kind, 'invalid-cursor');
  assert.deepEqual(controller.getState().items.map((item) => item.id), ['1', '2']);
  await controller.more();
  assert.equal(requests, 2);
});

test('restored public cards survive offline but explicit 401/403 revokes the visible cache', async()=>{
  for(const code of [401,403]) {
    let error = new Error('Network error');
    const controller=controllerWith(async()=>{throw error});
    controller.restore({items:[piece(1)],facets:null,sortMenu:[],effectiveSort:null,savedAt:1});
    await controller.load({},null);
    assert.equal(controller.getState().items.length,1);assert.equal(controller.getState().restored,true);
    error={response:{status:code}};
    const denied=await controller.load({},null);
    assert.equal(denied.status,code);assert.equal(controller.getState().items.length,0);assert.equal(controller.getState().restored,false);assert.equal(controller.getState().phase,'error');
  }
});

test('fresh first page reuses exact cards but all changed fields and ordering win', async () => {
  const make = (id, amount=100, stock=1, url='https://media.test/one', target=id) => ({
    ...piece(id), sourceId:id, sourceType:'PRODUCT', title:id,
    target:{type:'PRODUCT',id:target}, price:{amount,currency:'NGN'},
    availability:{totalStock:stock}, media:{url},
  });
  let response=[make('a'),make('b')];
  const controller=controllerWith(async()=>page(structuredClone(response),null));
  await controller.load({},null);
  const original=controller.getState().items;
  await controller.refresh();
  assert.equal(controller.getState().items,original);
  response=[make('b',200),make('a')];
  await controller.refresh();
  const changed=controller.getState().items;
  assert.deepEqual(changed.map(x=>x.id),['b','a']);
  assert.equal(changed[1],original[0]);
  assert.notEqual(changed[0],original[1]);
  assert.equal(changed[0].price.amount,200);
  for(const next of [make('b',200,0),make('b',200,0,'https://media.test/two'),make('b',200,0,'https://media.test/two','other')]){
    const previous=controller.getState().items[0];
    response=[next];
    await controller.refresh();
    assert.notEqual(controller.getState().items[0],previous);
    assert.deepEqual(controller.getState().items,[next]);
  }
});

test('public sections retain exact objects only; personalized sections are never reused',()=>{
  const base={key:'watch',personal:false,title:'Brands to watch',items:[piece('a'),piece('b')]};
  const privateSection={...base,key:'personal',personal:true};
  const prior=[base,privateSection];
  const next=contract.retainMarketV2PublicSections(prior,structuredClone(prior));
  assert.equal(next[0],base);
  assert.notEqual(next[1],privateSection);
  const changed=contract.retainMarketV2PublicSections([base],[{...structuredClone(base),title:'Fresh picks',items:[piece('b'),{...piece('a'),title:'Updated'}]}]);
  assert.equal(changed[0].title,'Fresh picks');
  assert.equal(changed[0].items[0],base.items[1]);
  assert.notEqual(changed[0].items[1],base.items[0]);
  assert.equal(contract.retainMarketV2PublicSections([base],[]).length,0);
});

test('late response from prior actor epoch cannot be accepted or reused',async()=>{
  let epoch=1, finish;
  const controller=new MarketV2ListController({fetch:()=>new Promise(resolve=>finish=resolve),now:()=>1,guestSession:()=>null,sessionEpoch:()=>epoch,includeFacets:true});
  const pending=controller.load({},null);
  epoch=2;
  finish(page([piece('old')],null));
  assert.equal((await pending).kind,'superseded');
  assert.deepEqual(controller.getState().items,[]);
});

test('fresh live warm focus skips fetch; boot, stale, restored or failed focus requires validation',()=>{
  const now=contract.MARKET_V2_EPOCH_MS*20+60000;
  assert.equal(contract.marketV2HomeShouldRefresh(now-1000,now,false,false),false);
  assert.equal(contract.marketV2HomeShouldRefresh(null,now,false,false),true);
  assert.equal(contract.marketV2HomeShouldRefresh(now-1000,now,true,false),true);
  assert.equal(contract.marketV2HomeShouldRefresh(now-1000,now,false,true),true);
  assert.equal(contract.marketV2HomeShouldRefresh(now-contract.MARKET_V2_FRESH_MS,now,false,false),true);
});
test('old environment completion cannot enter current warm list',async()=>{
  let env='sit',finish;
  const controller=new MarketV2ListController({fetch:()=>new Promise(resolve=>finish=resolve),now:()=>1,guestSession:()=>null,sessionEpoch:()=>1,environment:()=>env,includeFacets:true});
  const pending=controller.load({},null);
  env='other';
  finish(page([piece('old')],null));
  assert.equal((await pending).kind,'superseded');
  assert.deepEqual(controller.getState().items,[]);
});
