const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');
const structuralSharingPath = path.join(repoRoot, 'src', 'query', 'structuralSharing.ts');
const queryClientPath = path.join(repoRoot, 'src', 'query', 'queryClient.ts');
const queryKeysPath = path.join(repoRoot, 'src', 'query', 'queryKeys.ts');
const cachedQueryPath = path.join(repoRoot, 'src', 'cache', 'cachedQuery.ts');

function loadModule(filePath) {
  const outputText = ts.transpileModule(fs.readFileSync(filePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: filePath,
  }).outputText;

  const moduleShim = { exports: {} };
  vm.runInThisContext(`(function (module, exports, require) {\n${outputText}\n})`)(
    moduleShim,
    moduleShim.exports,
    (specifier) => specifier.startsWith('../utils/') ? loadModule(path.resolve(path.dirname(filePath), specifier + '.ts')) : require(specifier),
  );
  return moduleShim.exports;
}

const {
  getSignedUrlIdentity,
  isEquivalentSignedUrl,
  replaceEqualDeepPreservingSignedUrls,
} = loadModule(structuralSharingPath);

const BASE =
  'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/wiez-sit-media/POST_IMAGE/user_1/cover.jpg';

const signed = (issuedAt, signature, expiresSeconds = 604800) =>
  `${BASE}?X-Amz-Algorithm=AWS4-HMAC-SHA256` +
  `&X-Amz-Credential=AKIA%2F20260808%2Fus-east-1%2Fs3%2Faws4_request` +
  `&X-Amz-Date=${issuedAt}&X-Amz-Expires=${expiresSeconds}` +
  `&X-Amz-SignedHeaders=host&X-Amz-Signature=${signature}`;

const DURING_VALIDITY = Date.UTC(2026, 7, 9, 9, 0, 0);

assert.equal(
  getSignedUrlIdentity(signed('20260808T090000Z', 'aaa')),
  BASE,
  'signed URLs must key on the object path, not the signature',
);
assert.equal(
  getSignedUrlIdentity('https://cdn.example/POST_IMAGE/cover.jpg'),
  null,
  'unsigned URLs must compare as ordinary strings',
);

assert.equal(
  isEquivalentSignedUrl(
    signed('20260808T090000Z', 'aaa'),
    signed('20260808T091500Z', 'bbb'),
    DURING_VALIDITY,
  ),
  true,
  're-signed URL for the same object must count as unchanged',
);
assert.equal(
  isEquivalentSignedUrl(
    signed('20260808T090000Z', 'aaa', 3600),
    signed('20260808T093000Z', 'bbb'),
    Date.UTC(2026, 7, 8, 9, 30, 0),
  ),
  false,
  'a cached URL close to expiry must be replaced, never held',
);

const amzDate = (ms) =>
  new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const ISSUED_AT = amzDate(Date.now() - 60_000);
const RESIGNED_AT = amzDate(Date.now() - 30_000);

const previous = {
  items: [
    { id: 'c1', title: 'Resort', coverImage: signed(ISSUED_AT, 'aaa') },
    { id: 'c2', title: 'Bridal', coverImage: signed(ISSUED_AT, 'ccc') },
  ],
};
const resigned = {
  items: [
    { id: 'c1', title: 'Resort', coverImage: signed(RESIGNED_AT, 'bbb') },
    { id: 'c2', title: 'Bridal', coverImage: signed(RESIGNED_AT, 'ddd') },
  ],
};
assert.equal(
  replaceEqualDeepPreservingSignedUrls(previous, resigned),
  previous,
  'a revalidation that changed nothing but signatures must keep every reference',
);

const edited = {
  items: [
    { id: 'c1', title: 'Resort 2026', coverImage: signed(RESIGNED_AT, 'bbb') },
    { id: 'c2', title: 'Bridal', coverImage: signed(RESIGNED_AT, 'ddd') },
  ],
};
const mergedEdit = replaceEqualDeepPreservingSignedUrls(previous, edited);
assert.notEqual(mergedEdit, previous, 'a real edit must still propagate');
assert.equal(mergedEdit.items[0].title, 'Resort 2026');
assert.equal(
  mergedEdit.items[1],
  previous.items[1],
  'an untouched sibling row must keep its identity so it does not re-render',
);

const grown = replaceEqualDeepPreservingSignedUrls(previous, {
  items: [...resigned.items, { id: 'c3' }],
});
assert.equal(grown.items.length, 3, 'added rows must survive');
assert.equal(grown.items[0], previous.items[0], 'existing rows must not be rebuilt');

const avatarBefore = {
  profileImageId: 'file_1',
  profileImage: signed(ISSUED_AT, 'aaa'),
};
const avatarReplaced = {
  profileImageId: 'file_2',
  profileImage: signed(RESIGNED_AT, 'bbb'),
};
const avatarMerged = replaceEqualDeepPreservingSignedUrls(avatarBefore, avatarReplaced);
assert.equal(
  avatarMerged.profileImage,
  avatarReplaced.profileImage,
  'a re-signed URL must NOT be preserved when a sibling field also changed',
);
assert.equal(avatarMerged.profileImageId, 'file_2');
assert.equal(
  replaceEqualDeepPreservingSignedUrls(avatarBefore, {
    profileImageId: 'file_1',
    profileImage: signed(RESIGNED_AT, 'bbb'),
  }),
  avatarBefore,
  'a signature-only refresh must still keep the cached URL and its reference',
);

const queryClientSource = fs.readFileSync(queryClientPath, 'utf8');
assert.match(
  queryClientSource,
  /structuralSharing:\s*\(previous,\s*next\)\s*=>\s*\n?\s*replaceEqualDeepPreservingSignedUrls\(previous,\s*next\)/,
  'queryClient must install the signed-URL-aware structural sharing',
);

const { isPersistableWiezQueryKey, PRIVATE_QUERY_ROOTS } = loadModule(queryKeysPath);
assert.equal(
  isPersistableWiezQueryKey(['reviews', 'mine', 'user_1']),
  true,
  'reviews must survive an app restart like the catalog tabs do',
);
assert.equal(
  isPersistableWiezQueryKey(['orders', 'list', 'user_1']),
  false,
  'orders carry addresses and payment references — never persist them to disk',
);
assert.equal(
  isPersistableWiezQueryKey(['brandFinance', 'bundle', 'brand_1']),
  false,
  'brand finance must stay memory-only',
);
for (const root of ['reviews', 'orders', 'brandFinance']) {
  assert.equal(
    PRIVATE_QUERY_ROOTS.has(root),
    true,
    `${root} must be purged on logout`,
  );
}

const cachedQuerySource = fs.readFileSync(cachedQueryPath, 'utf8');
assert.match(
  cachedQuerySource,
  /setData\(cached\);\s*\n\s*setIsLoading\(cached === undefined\);/,
  'a key change with no cache must clear data, not leave the previous key visible',
);

console.log('structural sharing contract: OK');
