const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'src/features/studio/studioOrdersInfo.ts'),'utf8');
const moduleFixture={exports:{}};
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
vm.runInNewContext(compiled,{exports:moduleFixture.exports,module:moduleFixture});
const script=moduleFixture.exports.STUDIO_ORDERS_INFO_SCRIPT;
for(const [pathname,search,ready,wantOpen] of [
  ['/studio','?tab=orders',true,true],['/studio','?tab=orders&orderTab=custom',true,true],
  ['/studio/custom-orders','',true,true],['/studio/custom-orders/','',true,true],
  ['/studio','?tab=orders',false,true],['/studio/custom-orders','',false,true],
  ['/studio','?tab=analytics',true,false],['/studio/custom-orders/id','',true,false],
  ['/studio/store','?tab=orders',true,false],['/discover','?tab=orders',true,false],
]){
  let opened=0, clicked=0;
  const context={URLSearchParams,CustomEvent:class{constructor(type){this.type=type;}},
    window:{location:{pathname,search},dispatchEvent:event=>{assert.equal(event.type,'wiez:studio-orders-info-open');opened++;}},
    document:{querySelector:selector=>selector==='[data-studio-orders-info-ready]'?(ready?{}:null):{click:()=>clicked++}}};
  vm.runInNewContext(script,context);
  assert.equal(opened,ready&&wantOpen?1:0);
  assert.equal(clicked,!ready&&wantOpen?1:0);
}
const shell=fs.readFileSync(path.join(root,'app/(tabs)/studio/webview.tsx'),'utf8');
assert.match(shell,/ordersHeaderRoute && loadState === 'ready' \? \(/);
assert.match(shell,/accessibilityLabel="About orders"/);
assert.match(shell,/injectJavaScript\(STUDIO_ORDERS_INFO_SCRIPT\)/);
assert.match(shell,/dataset.nativeOrdersInfo = 'true'/);
console.log('Studio orders info: guarded standard/custom route, legacy fallback, non-order/deep routes rejected, native action and availability confirmed.');
