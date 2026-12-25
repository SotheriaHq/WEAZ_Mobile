const assert=require('node:assert/strict'), fs=require('fs'), path=require('path'), vm=require('vm'),ts=require('typescript');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const m={exports:{}};vm.runInNewContext(ts.transpileModule(read('src/features/catalog/catalogPagerLayout.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:m,exports:m.exports});
const p=m.exports;
for(const viewportHeight of [600,740,900]){
  const floor=p.catalogMinimumVisiblePagerHeight({viewportHeight,pageTop:350,scrollOffset:220,endInset:80});
  assert.equal(floor,viewportHeight-130-80);
  assert.equal(p.catalogPagerHeight(220,720,500,true,floor),720,'long source held during horizontal transition');
  assert.equal(p.catalogPagerHeight(220,720,500,false,floor),Math.max(220,floor),'short destination cannot clamp a visible viewport');
  assert.equal(p.catalogPagerHeight(undefined,220,500,true,floor),Math.max(220,floor),'unknown target holds the last real source height rather than a synthetic 500');
  assert.equal(p.catalogPagerHeight(120,180,500,true),180,'known short-to-short pages do not inflate');
  assert.equal(p.catalogMinimumVisiblePagerHeight({viewportHeight,pageTop:350,scrollOffset:0,endInset:80}),Math.max(0,viewportHeight-350-80));
}
const a=p.catalogMeasurementScope('brand-A','owner-A',390),b=p.catalogMeasurementScope('brand-B','owner-B',390);
const measure=p.recordCatalogPageHeight({scope:a,values:{}},a,a,'Collections:Drafts',220);
assert.equal(p.catalogPageHeights(measure,b)['Collections:Drafts'],undefined);
assert.equal(p.recordCatalogPageHeight(measure,b,a,'Collections:Needs Attention',120),measure);
const c=read('app/(tabs)/catalog/index.tsx'),tabs=read('components/catalog/Tabs.tsx'),reviews=read('components/reviews/ReviewsTab.tsx');
assert.match(c,/key=\{`\$\{measurementScope\}:Collections`\}/,'filter controls are not unmounted on each count change');
assert.doesNotMatch(c,/key=\{`\$\{measurementScope\}:Collections:\$\{visibilityFilter\}`\}/);
assert.match(c,/renderKey=\{`Collections:\$\{visibilityFilter\}`\}/,'hidden content batches do not reset when Shop or Reviews selected');
assert.match(c,/if \(key.startsWith\('Collections:'\) && key !== `Collections:\$\{visibilityFilterRef.current\}`\) return/);
assert.match(c,/dataActiveTab === 'Reviews' && shouldMountReviewsTab && canonicalStoreBrandId/,'hidden Reviews null does not measure a collapsed page');
assert.match(tabs,/tab.availability === 'Open' \? 'store-open' : tab.availability === 'Closed' \? 'store-closed' : 'store-limited'/);
assert.doesNotMatch(tabs,/#22a06b|#d45965|#cf8a26/);
assert.match(reviews,/Reviews are unavailable[\s\S]*?Review information cannot be displayed/);
assert.match(reviews,/No published reviews yet/);
console.log('Catalog scoped stable geometry and canonical store badge contracts passed across compact and tall viewports');

const menuModule={exports:{}};vm.runInNewContext(ts.transpileModule(read('src/navigation/floatingMenuPosition.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:menuModule,exports:menuModule.exports});
const position=menuModule.exports.resolveClearTriggerMenuPosition;
for(const y of [40,220,500,650]){
 const args={anchorY:y,anchorHeight:44,menuHeight:172,viewportHeight:740,topInset:24,bottomInset:0};
 const r=position(args),height=Math.min(args.menuHeight,r.maxHeight);
 assert.ok(r.top>=args.anchorY+args.anchorHeight+args.topInset || r.top+height<=args.anchorY,'popover always clears both possible trigger coordinate origins');
 assert.ok(r.top+height<=args.viewportHeight-8);
}
const compact=position({anchorY:130,anchorHeight:44,menuHeight:172,viewportHeight:300,topInset:24,bottomInset:0});
assert.ok(compact.maxHeight<172,'tiny viewport bounds the option scroller');
const menu=read('components/ui/AppFloatingMenu.tsx');
assert.match(menu,/if \(clearTrigger\) \{\s*fadeAnim.setValue\(1\);\s*scaleAnim.setValue\(1\)/);
assert.match(c,/clearTrigger onOpened=\{warmDesignEditorMetadata\}/);
assert.doesNotMatch(c,/void warmDesignEditorMetadata\(\);\s*perfMark/);
console.log('Creator popover viewport/trigger clearance and immediate open contracts passed');
