const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

const searchScreen = read('app/search.tsx');


assert.match(
  searchScreen,
  /SEARCH_SCREEN_DEBOUNCE_MS\s*=\s*350/,
  'Search screen must debounce network-backed query changes.',
);
assert.match(
  searchScreen,
  /activeSearchRequestKeyRef/,
  'Search screen must dedupe duplicate in-flight searches.',
);
assert.match(
  searchScreen,
  /setTimeout\(\(\) => \{[\s\S]*SEARCH_SCREEN_DEBOUNCE_MS/,
  'Search screen debounce timeout must use the shared debounce budget.',
);
assert.doesNotMatch(
  searchScreen,
  /setFilterType\(option\.key\);[\s\S]{0,160}void runSearch\(query,\s*option\.key/,
  'Changing a search filter must not also fire an immediate duplicate search request.',
);

console.log('Request budget contract passed.');
