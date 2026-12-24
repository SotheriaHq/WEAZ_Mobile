const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const m={exports:{}};
vm.runInNewContext(ts.transpileModule(read('src/features/catalog/catalogPagerLayout.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:m,exports:m.exports});
const {catalogRestorableOffset,catalogEmptyTitle}=m.exports;
assert.equal(catalogRestorableOffset(650,undefined,1500,700),null,'estimated page cannot restore');
assert.equal(catalogRestorableOffset(650,360,900,700),null,'short loading frame cannot swallow saved offset');
assert.equal(catalogRestorableOffset(650,920,1500,700),650,'real tall content restores saved offset');
assert.equal(catalogRestorableOffset(650,920,1500,0),null,'unlaid viewport cannot restore');
assert.equal(catalogRestorableOffset(0,undefined,0,0),0);
const screen=read('app/(tabs)/catalog/index.tsx');
assert.match(screen,/catalogRestorableOffset\(restoreTargetRef\.current, tabHeights\[visualTabKey\], outerContentHeight, outerViewportHeight\)/);
assert.match(screen,/onContentSizeChange=\{\(_, height\) => setOuterContentHeight\(height\)\}/);
assert.match(screen,/onTouchStart=\{\(\) => \{\s*cancelPendingRestore\(\)/);
assert.match(screen,/if \(hasRestoredScrollRef\.current \|\| !outerScrollRef\.current\) return/);
assert.match(screen,/if \(!catalogUiStateKey \|\| !hasRestoredScrollRef\.current\) return/);
assert.match(screen,/const request = JSON\.stringify\(\[measurementScope, routeTab, routeProductId\]\)/);
assert.match(screen,/tabPagerRef\.current\?\.scrollTo\(\{ x: index \* containerWidth, animated: false \}\)/);
assert.match(screen,/onLayout=\{\(\) => setPagerLayoutScope\(measurementScope\)\}/);
console.log('Catalogue scroll restoration geometry, user cancellation and route-to-pager wiring passed');

const statuses = {
 'Public':'No published content','Private':'No private content','Drafts':'No drafts',
 'In Review':'Nothing in review','Needs Attention':'Nothing needs attention',
 'Changes Requested':'No changes requested','Rejected':'No rejected content',
};
for (const [status, title] of Object.entries(statuses)) {
 assert.equal(catalogEmptyTitle(status,true),title);
 assert.equal(catalogEmptyTitle(status,false),'No published content');
}
assert.match(screen,/catalogEmptyTitle\(visibility, isOwner\)/);
assert.match(screen,/listDenied \|\| listDisposition === 'error' \?/);
assert.match(screen,/isLoading=\{listDisposition === 'loading'\}/);
assert.match(screen,/<EmptyCollections isOwner=\{isOwner\} visibility=\{visibilityFilter\} \/>/);
const emptyState=screen.slice(screen.indexOf('const EmptyCollections'),screen.indexOf('const StoreSetupRequiredNotice'));
assert.doesNotMatch(emptyState,/Create Design|first design|<Button/);
console.log('Catalogue contextual empty state: all seven owner statuses and visitor fallback passed');
