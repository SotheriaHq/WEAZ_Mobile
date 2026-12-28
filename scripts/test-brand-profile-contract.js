const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { compile, createScriptRequire } = require('./helpers/mobile-script-require');

const repoRoot = path.resolve(__dirname, '..');
const brandApiPath = path.join(repoRoot, 'src', 'api', 'BrandApi.ts');
const imageUriPath = path.join(repoRoot, 'src', 'hooks', 'useResolvedImageUri.ts');
const formatCountPath = path.join(repoRoot, 'src', 'utils', 'formatCount.ts');
const catalogPath = path.join(repoRoot, 'app', '(tabs)', 'catalog', 'index.tsx');
const badgePath = path.join(repoRoot, 'components', 'catalog', 'ProfileBadge.tsx');
const appBadgePath = path.join(repoRoot, 'components', 'ui', 'AppBadge.tsx');
const brandHeaderPath = path.join(repoRoot, 'components', 'catalog', 'BrandProfileHeader.tsx');
const socialLinksPath = path.join(repoRoot, 'src', 'utils', 'socialLinks.ts');
const brandLocationPatchPath = path.join(repoRoot, 'src', 'utils', 'brandLocationPatch.ts');
const editProfilePath = path.join(repoRoot, 'app', '(tabs)', 'catalog', 'edit-profile.tsx');
const studioWebViewPath = path.join(repoRoot, 'app', '(tabs)', 'studio', 'webview.tsx');
const brandTagsPath = path.join(repoRoot, 'src', 'data', 'brandTags.ts');
const brandTagDtoPath = path.join(
  process.env.CONTRACT_BACKEND_ROOT || path.resolve(repoRoot, '..', 'bthreadly'),
  'src',
  'brands',
  'dto',
  'update-brand-profile.dto.ts',
);

function loadBrandApiWithMock(mockApiClient) {
  const module = { exports: {} };
  const scriptRequire = createScriptRequire({
    repoRoot,
    mocks: {
      './httpClient': { apiClient: mockApiClient, getApiEnvironmentKey:()=> 'synthetic-profile-env' },
      '@/src/api/httpClient': { apiClient: mockApiClient, getApiEnvironmentKey:()=> 'synthetic-profile-env' },
      '@/src/features/catalog/catalogEntity': {
        resolveCatalogEntityType: (value, fallback = null) => {
          if (value && typeof value === 'object' && typeof value.entityType === 'string') {
            return value.entityType;
          }
          return fallback;
        },
      },
    },
  });
  const sandbox = {
    module,
    exports: module.exports,
    require: (request) => scriptRequire(request, brandApiPath),
    console,
  };

  vm.runInNewContext(compile(brandApiPath), sandbox, { filename: brandApiPath });
  return module.exports;
}

function loadFormatCount() {
  const module = { exports: {} };
  const sandbox = {
    module,
    exports: module.exports,
    require: createScriptRequire({ repoRoot }),
  };

  vm.runInNewContext(compile(formatCountPath), sandbox, { filename: formatCountPath });
  return module.exports.formatCount;
}

function loadSocialLinks() {
  const module = { exports: {} };
  const sandbox = {
    module,
    exports: module.exports,
    URL,
    require: createScriptRequire({ repoRoot }),
  };

  vm.runInNewContext(compile(socialLinksPath), sandbox, { filename: socialLinksPath });
  return module.exports;
}

function loadImageResolverWithMock(mockBrandApi) {
  const module = { exports: {} };
  const queryCalls = [];
  const scriptRequire = createScriptRequire({
    repoRoot,
    mocks: {
      react: {
        useEffect: () => undefined,
        useRef: (value) => ({ current: value }),
        useState: (value) => [typeof value === 'function' ? value() : value, () => undefined],
      },
      'react-native': { Platform: { OS: 'ios' } },
      'expo-image': { Image: { prefetch: async () => true } },
      '@/src/api/BrandApi': { brandApi: mockBrandApi },
      '@/src/api/httpClient': { getApiEnvironmentKey:()=> 'synthetic-profile-env' },
      '@/src/features/feed/utils/feedDiagnostics': {
        mediaDevLog: () => undefined,
        mediaDevWarn: () => undefined,
      },
      '@/src/query/queryClient': {
        queryClient: {
          getQueryData: () => undefined,
          removeQueries: () => undefined,
          fetchQuery: async ({ queryKey, queryFn }) => {
            queryCalls.push(queryKey);
            return queryFn();
          },
        },
      },
      '@/src/query/queryKeys': {
        queryKeys: {
          media: {
            publicUrl: (fileId) => ['media', 'publicUrl', fileId],
            signedUrl: (fileId) => ['media', 'signedUrl', fileId],
          },
        },
      },
    },
  });
  const sandbox = {
    module,
    exports: module.exports,
    require: (request) => scriptRequire(request, imageUriPath),
    console,
    URL,
    setTimeout,
    clearTimeout,
  };

  vm.runInNewContext(compile(imageUriPath), sandbox, { filename: imageUriPath });
  return { exports: module.exports, queryCalls };
}

async function main() {
  const calls = [];
  const patches = [];
  const locationModule = { exports: {} };
  vm.runInNewContext(compile(brandLocationPatchPath), {
    module: locationModule,
    exports: locationModule.exports,
    require: createScriptRequire({ repoRoot }),
  }, { filename: brandLocationPatchPath });
  const { buildBrandLocationPatch, resolveBrandLocationTuple, selectBrandCountry, selectBrandState } = locationModule.exports;
  const plain = (value) => JSON.parse(JSON.stringify(value));
  const historical = { brandCountry: 'American Samoa', brandState: 'Lagos State', brandCity: 'Eti-Osa' };
  const nigeria = { brandCountry: 'Nigeria', brandState: 'Lagos State', brandCity: 'Eti-Osa' };
  assert.deepEqual(plain(buildBrandLocationPatch(historical, historical)), {});
  assert.deepEqual(plain(buildBrandLocationPatch({ ...historical, brandState: ' lagos state ' }, historical)), {});
  assert.equal(selectBrandCountry('Nigeria', ' nigeria '), null);
  assert.equal(selectBrandState('Lagos State', 'lagos state'), null);
  assert.deepEqual(plain(selectBrandCountry('Nigeria', 'American Samoa')), {
    brandCountry: 'American Samoa', brandState: '', brandCity: '',
  });
  assert.deepEqual(plain(selectBrandState('Lagos State', 'Ogun State')), {
    brandState: 'Ogun State', brandCity: '',
  });
  assert.deepEqual(plain(buildBrandLocationPatch({ brandCountry: 'American Samoa', brandState: '', brandCity: '' }, nigeria)), {
    brandCountry: 'American Samoa', brandState: null, brandCity: null,
  });
  assert.deepEqual(plain(buildBrandLocationPatch({ ...nigeria, brandState: 'Ogun State', brandCity: '' }, nigeria)), {
    brandState: 'Ogun State', brandCity: null,
  });
  assert.deepEqual(plain(buildBrandLocationPatch({ ...nigeria, brandCity: '' }, nigeria)), { brandCity: null });
  assert.deepEqual(plain(buildBrandLocationPatch({ brandCountry: 'Unknown Territory', brandState: 'North', brandCity: 'Unknown area' }, nigeria)), {
    brandCountry: 'Unknown Territory', brandState: 'North', brandCity: 'Unknown area',
  });
  assert.deepEqual(plain(resolveBrandLocationTuple({
    country: 'American Samoa', state: null, city: null,
    brandCountry: 'Nigeria', brandState: 'Lagos State', brandCity: 'Eti-Osa',
  })), { brandCountry: 'American Samoa', brandState: null, brandCity: null });
  assert.deepEqual(plain(resolveBrandLocationTuple(nigeria)), nigeria);
  const mockApiClient = {
    patch: async (url, payload) => { patches.push({ url, payload: plain(payload) }); return { data: {} }; },
    get: async (url) => {
      calls.push(url);
      return {
        data: {
          data: {
            id: 'brand-owner-1',
            brandFullName: 'Maison Vant',
            description: 'Luxury menswear.',
            location: 'American Samoa',
            country: 'American Samoa',
            state: null,
            city: null,
            brandCountry: 'Nigeria',
            brandState: 'Lagos State',
            brandCity: 'Eti-Osa',
            logoImage: 'https://cdn.test/logo.jpg',
            logoImageId: 'logo-file-id',
            logoImageMeta: {
              fileId: 'logo-file-id',
              s3Url: 'https://s3.test/logo.jpg',
              url: 'https://cdn.test/logo.jpg',
            },
            bannerImage: 'https://cdn.test/banner.jpg',
            bannerImageId: 'banner-file-id',
            bannerImageMeta: {
              fileId: 'banner-file-id',
              s3Url: 'https://s3.test/banner.jpg',
              url: 'https://cdn.test/banner.jpg',
            },
            tags: ['menswear', 'sustainable', 'minimalist', 'atelier'],
            isStoreOpen: true,
            storeStatus: 'OPEN',
            emailVerified: true,
            verified: true,
            verificationStatus: 'APPROVED',
            verificationBadgeVisible: true,
            averageRating: 4.9,
            totalReviews: 18,
            collectionsCount: 248,
            designsCount: 248,
            productsCount: 12,
            patchesCount: 12400,
            followersCount: 12400,
            totalThreads: 1800,
            totalLikes: 1800,
            totalShares: null,
            publicProfileUrl: 'https://threadly.test/u/maison-vant',
            qrTargetUrl: 'https://threadly.test/u/maison-vant',
            shareUrl: 'https://threadly.test/u/maison-vant',
          },
        },
      };
    },
  };

  const { brandApi } = loadBrandApiWithMock(mockApiClient);
  const profile = await brandApi.getProfileById('brand-owner-1');

  assert.equal(calls[0], '/brands/brand-owner-1');
  assert.equal(profile.logoImage, 'https://cdn.test/logo.jpg');
  assert.equal(profile.logoImageId, 'logo-file-id');
  assert.equal(profile.logoImageMeta.fileId, 'logo-file-id');
  assert.equal(profile.bannerImage, 'https://cdn.test/banner.jpg');
  assert.equal(profile.bannerImageId, 'banner-file-id');
  assert.equal(profile.bannerImageMeta.fileId, 'banner-file-id');
  assert.equal(profile.storeStatus, 'OPEN');
  assert.equal(profile.emailVerified, true);
  assert.equal(profile.verified, true);
  assert.equal(profile.verificationBadgeVisible, true);
  assert.equal(profile.averageRating, 4.9);
  assert.equal(profile.totalReviews, 18);
  assert.equal(profile.collectionsCount, 248);
  assert.equal(profile.designsCount, 248);
  assert.equal(profile.productsCount, 12);
  assert.equal(profile.followersCount, 12400);
  assert.equal(profile.totalThreads, 1800);
  assert.equal(profile.totalLikes, 1800);
  assert.equal(profile.totalShares, null);
  assert.equal(profile.publicProfileUrl, 'https://threadly.test/u/maison-vant');
  assert.equal(profile.qrTargetUrl, 'https://threadly.test/u/maison-vant');
  assert.equal(profile.shareUrl, 'https://threadly.test/u/maison-vant');
  assert.equal(profile.brandCountry, 'American Samoa');
  assert.equal(profile.brandState, null);
  assert.equal(profile.brandCity, null);
  await brandApi.updateProfile('brand-owner-1', buildBrandLocationPatch({
    brandCountry: 'American Samoa', brandState: '', brandCity: '',
  }, nigeria));
  assert.deepEqual(patches, [{
    url: '/brands/brand-owner-1',
    payload: { brandCountry: 'American Samoa', brandState: null, brandCity: null },
  }]);

  // Actual API normalization must retain LIMITED rather than inferring OPEN
  // from the raw setup flag, including during the older backend's rollout.
  for (const [wireStatus, expectedStatus, verificationStatus, isStoreOpen] of [
    ['LIMITED', 'LIMITED', 'NOT_SUBMITTED', true],
    ['OPEN', 'LIMITED', 'PHYSICAL_PENDING', true],
    ['OPEN', 'OPEN', 'APPROVED', true],
    ['CLOSED', 'CLOSED', 'REJECTED', false],
    ['OPEN', 'CLOSED', 'NOT_SUBMITTED', false],
    ['PENDING_VERIFICATION', 'CLOSED', 'IN_REVIEW', false],
    ['PENDING_VERIFICATION', 'PENDING_VERIFICATION', 'IN_REVIEW', true],
  ]) {
    const { brandApi: fixtureBrandApi } = loadBrandApiWithMock({
      get: async () => ({ data: { data: { id: 'fixture-brand', storeStatus: wireStatus, verificationStatus, isStoreOpen } } }),
    });
    const fixture = await fixtureBrandApi.getProfileById('fixture-brand');
    assert.equal(fixture.storeStatus, expectedStatus);
    assert.equal(fixture.isStoreOpen, isStoreOpen);
    assert.equal(fixture.verificationStatus, verificationStatus);
  }

  // New servers preserve legacy wire status exactly; canonical availability
  // drives updated clients across every existing verification state.
  for (const verificationStatus of ['NOT_SUBMITTED', 'PENDING', 'IN_REVIEW', 'ADDITIONAL_INFO_REQUESTED', 'PHYSICAL_PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']) {
    for (const isStoreOpen of [false, true]) {
      const legacy = ['PENDING', 'IN_REVIEW', 'ADDITIONAL_INFO_REQUESTED'].includes(verificationStatus)
        ? 'PENDING_VERIFICATION' : isStoreOpen ? 'OPEN' : 'CLOSED';
      const availability = !isStoreOpen ? 'CLOSED' : verificationStatus === 'APPROVED' ? 'OPEN' : 'LIMITED';
      const { brandApi: fixtureBrandApi } = loadBrandApiWithMock({
        get: async () => ({ data: { data: { id: 'fixture-brand', storeStatus: legacy, storeAvailability: availability, verificationStatus, isStoreOpen } } }),
      });
      const fixture = await fixtureBrandApi.getProfileById('fixture-brand');
      assert.equal(fixture.storeAvailability, availability);
      assert.equal(fixture.storeStatus, availability);
      assert.equal(fixture.isStoreOpen, isStoreOpen);
      assert.equal(fixture.verificationStatus, verificationStatus);
    }
  }
  // Fail safely if a rolling server responds with incompatible fields.
  for (const [isStoreOpen, verificationStatus, expected] of [[false, 'APPROVED', 'CLOSED'], [true, 'REJECTED', 'LIMITED']]) {
    const { brandApi: fixtureBrandApi } = loadBrandApiWithMock({
      get: async () => ({ data: { data: { id: 'fixture-brand', storeStatus: 'OPEN', storeAvailability: 'OPEN', verificationStatus, isStoreOpen } } }),
    });
    const fixture = await fixtureBrandApi.getProfileById('fixture-brand');
    assert.equal(fixture.storeAvailability, expected);
    assert.equal(fixture.storeStatus, expected);
  }

  const resolverCalls = [];
  const { exports: imageResolver } = loadImageResolverWithMock({
    getPublicFileUrl: async (fileId) => {
      resolverCalls.push(['public', fileId]);
      return 'https://signed.example/banner.jpg';
    },
    getPrivateSignedFileUrl: async (fileId) => {
      resolverCalls.push(['private', fileId]);
      return null;
    },
  });
  const resolvedBannerUri = await imageResolver.resolveImageUri({
    src: 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/wiez-sit-media/BANNER_IMAGE/brand/banner.jpg',
    fileId: 'banner-file-id',
  });

  assert.equal(resolvedBannerUri, 'https://signed.example/banner.jpg');
  assert.deepEqual(resolverCalls, [['public', 'banner-file-id']]);

  const formatCount = loadFormatCount();
  assert.equal(formatCount(999), '999');
  assert.equal(formatCount(1200), '1.2K');
  assert.equal(formatCount(12400), '12.4K');
  assert.equal(formatCount(1000000), '1M');

  const catalogSource = fs.readFileSync(catalogPath, 'utf8');
  assert.match(catalogSource, /getBrandBadges\(/);
  // The query still outranks held state. What changed is the FALLBACK: held
  // `profile` state survives a param change on this one component (it serves
  // both `/catalog` and `/catalog/[brandId]`), so falling back to it
  // unconditionally kept another brand's catalogue on screen after the route
  // had already moved on, and the queries then followed that stale `profile.id`.
  // The old shape is asserted absent rather than merely replaced, because it is
  // the bug and not a style preference.
  assert.match(catalogSource, /const queriedProfile = profileDenied \? null : profileQuery\.data \?\? null/);
  assert.match(catalogSource, /const heldProfile = heldProfileScope\.current === profileViewerScope && profileIsForTarget\(profile, targetBrandId, user\)/);
  assert.match(catalogSource, /const effectiveProfile = profileDenied \? null : queriedProfile \?\? heldProfile/);
  assert.doesNotMatch(catalogSource, /profileQuery\.data !== undefined \? profileQuery\.data : profile\b/);
  assert.match(catalogSource, /effectiveProfile\?\.designsCount/);
  assert.match(catalogSource, /effectiveProfile\?\.collectionsCount/);
  assert.match(catalogSource, /effectiveProfile\?\.followersCount/);
  assert.match(catalogSource, /effectiveProfile\?\.totalThreads/);
  assert.match(catalogSource, /effectiveProfile\?\.totalLikes/);
  assert.match(catalogSource, /label:\s*totalThreads === 1 \? 'Thread' : 'Threads'/);
  assert.doesNotMatch(catalogSource, /label:\s*totalLikes === 1 \? 'Like' : 'Likes'/);
  assert.doesNotMatch(catalogSource, /totalShares.*stats\.push/s);
  assert.match(catalogSource, /effectiveProfile\?\.qrTargetUrl/);
  assert.match(catalogSource, /effectiveProfile\?\.publicProfileUrl/);
  assert.match(catalogSource, /effectiveProfile\?\.shareUrl/);
  assert.match(catalogSource, /buildProfileUrlFromConfig/);
  assert.doesNotMatch(catalogSource, /https:\/\/threadly\.app\/brand/);

  const badgeSource = fs.readFileSync(badgePath, 'utf8');
  assert.match(badgeSource, /brand_verified/);
  assert.match(badgeSource, /store_open/);
  assert.match(badgeSource, /pending_verification/);
  assert.match(badgeSource, /import \{ AppBadge, getStoreBadgeModel, type AppBadgeTone \}/);
  assert.match(badgeSource, /<AppBadge/);
  assert.match(badgeSource, /accessibilityLabel=\{badge\.accessibilityLabel\}/);
  assert.doesNotMatch(badgeSource, /rotate:\s*'45deg'/);

  /*
    Verification renders as the SEAL, not as a chip.

    Native used to draw a bordered "✦ Verified" pill while web drew the
    scalloped seal, so the same brand made two different-looking claims
    depending on which app you opened. These pin the split: verification
    variants go to `VerifiedSeal`, email verification collapses to a bare tick,
    and everything else is still a chip.
  */
  assert.match(badgeSource, /VerifiedSeal/);
  assert.match(badgeSource, /EmailVerifiedTick/);
  assert.match(badgeSource, /const SEAL_VARIANTS[\s\S]*brand_verified: 'brand'/);
  assert.doesNotMatch(
    badgeSource,
    /const SEAL_VARIANTS[\s\S]*store_open_verified:/,
    'open/closed variants carry a word ("Open"/"Closed") and must stay chips — a wordless seal would delete it',
  );

  const sealPath = path.join(repoRoot, 'components', 'ui', 'VerifiedSeal.tsx');
  const sealSource = fs.readFileSync(sealPath, 'utf8');
  const webSealCandidates = [
    path.join(repoRoot, '..', 'fthreadly-icons-phase5', 'src', 'components', 'brand', 'VerifiedBrandBadge.tsx'),
    path.join(repoRoot, '..', 'fthreadly', 'src', 'components', 'brand', 'VerifiedBrandBadge.tsx'),
  ];
  const webSealPath = webSealCandidates.find((candidate) => fs.existsSync(candidate));
  assert.match(sealSource, /MIN_LEGIBLE_SIZE = 20/);
  assert.match(sealSource, /<AruIcon name="verification-seal"/);
  assert.match(sealSource, /StoreStatusSeal/);
  assert.match(sealSource, /'store-open'/);
  assert.match(sealSource, /'store-closed'/);
  assert.match(sealSource, /'store-limited'/);
  if (webSealPath) {
    /*
      Phase 5 unified both clients onto canonical `<AruIcon name="verification-seal" />`
      sourced from identical Web and Mobile `definitions/verification-seal.ts` modules.
    */
    const webSealSource = fs.readFileSync(webSealPath, 'utf8');
    assert.ok(
      sealSource.includes('name="verification-seal"') &&
        webSealSource.includes('name="verification-seal"'),
      'web and native seals must render the canonical verification-seal AruIcon',
    );
    assert.ok(
      webSealSource.includes('MIN_LEGIBLE_SEAL_SIZE = 20'),
      'web seal must enforce MIN_LEGIBLE_SEAL_SIZE = 20 matching native MIN_LEGIBLE_SIZE',
    );
  } else {
    console.log('  (skipped web seal parity — sibling frontend checkout not present)');
  }

  const appBadgeSource = fs.readFileSync(appBadgePath, 'utf8');
  assert.match(appBadgeSource, /export type AppBadgeTone = 'primary' \| 'success' \| 'warning' \| 'muted' \| 'verified' \| 'neutral'/);
  assert.match(appBadgeSource, /export function getStoreBadgeModel/);
  assert.match(appBadgeSource, /state:\s*'open_verified'/);
  assert.match(appBadgeSource, /state:\s*'closed_verified'/);
  assert.match(appBadgeSource, /borderRadius:\s*tokens\.radius\.md/);
  assert.match(appBadgeSource, /iconBox:/);

  const brandHeaderSource = fs.readFileSync(brandHeaderPath, 'utf8');
  assert.doesNotMatch(brandHeaderSource, /<StoreStatusBadge|<StoreStatusSeal/);
  const shopTabsSource = fs.readFileSync(path.join(repoRoot, 'components', 'catalog', 'Tabs.tsx'), 'utf8');
  const shopCatalogSource = fs.readFileSync(catalogPath, 'utf8');
  assert.match(shopTabsSource, /accessibilityLabel=\{tab\.availability/);
  assert.match(shopCatalogSource, /key: 'Shop', label: 'Shop', availability: storeAvailability/);
  const availabilitySource = fs.readFileSync(badgePath, 'utf8');
  assert.match(availabilitySource, /if \(normalized === 'CLOSED'\) return 'Closed';/);
  assert.match(availabilitySource, /if \(isStoreOpen === false\) return 'Closed';\s*return undefined;/);

  let badgeTheme = 'light';
  const renderReact = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    memo: (component) => component,
    useId: () => ':badge-contract:',
    useMemo: (create) => create(),
  };
  const svgMock = { __esModule: true, default: 'svg' };
  for (const tag of ['Circle', 'ClipPath', 'Defs', 'Ellipse', 'G', 'Line', 'LinearGradient', 'Path', 'Polygon', 'Rect', 'Stop']) {
    svgMock[tag] = tag;
  }
  const requireSeal = createScriptRequire({
    repoRoot,
    mocks: {
      react: { __esModule: true, default: renderReact, ...renderReact },
      'react-native': { View: 'View' },
      'react-native-svg': svgMock,
      '@/src/theme/ThemeProvider': { useTheme: () => ({ scheme: badgeTheme, theme: { colors: { text: '#222222' } } }) },
    },
  });
  const { StoreStatusSeal } = requireSeal('@/components/ui/VerifiedSeal');
  const collectSealPaint = (node) => {
    if (Array.isArray(node)) return node.flatMap(collectSealPaint);
    if (!node || typeof node !== 'object') return [];
    if (typeof node.type === 'function') return collectSealPaint(node.type(node.props));
    return [node.props.fill, node.props.stroke, node.props.stopColor, ...collectSealPaint(node.props.children)]
      .filter((value) => typeof value === 'string' && /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value));
  };
  for (const scheme of ['light', 'dark']) {
    badgeTheme = scheme;
    for (const status of ['open', 'closed', 'limited']) {
      const inactive = StoreStatusSeal({ status, active: false });
      const active = StoreStatusSeal({ status, active: true });
      assert.equal(inactive.props.testID, 'store-status-seal-' + status);
      assert.equal(inactive.props.accessibilityLabel, 'Store ' + status);
      const neutralPaint = collectSealPaint(inactive);
      assert.ok(neutralPaint.length >= 10, 'expected gradient stops plus SVG fills/strokes for ' + status);
      for (const hex of neutralPaint) {
        assert.equal(hex.slice(1, 3), hex.slice(3, 5), 'expected neutral red/green: ' + hex);
        assert.equal(hex.slice(3, 5), hex.slice(5, 7), 'expected neutral green/blue: ' + hex);
      }
      assert.ok(collectSealPaint(active).includes('#b5952f'), 'verified handle retains its gold');
    }
  }
  assert.doesNotMatch(
    brandHeaderSource,
    /storeStatusCorner/,
    'the colour-only wavy square must not come back',
  );
  assert.match(brandHeaderSource, /BRAND_DESCRIPTION_PREVIEW_LINES\s*=\s*2/);
  assert.match(brandHeaderSource, /BRAND_DESCRIPTION_FALLBACK_TOGGLE_LENGTH/);
  assert.match(brandHeaderSource, /descriptionMeasureText/);
  assert.match(brandHeaderSource, /See more/);
  assert.match(brandHeaderSource, /See less/);
  const description = brandHeaderSource.slice(brandHeaderSource.indexOf('function BrandDescription'), brandHeaderSource.indexOf('function ContactIcon'));
  assert.equal((description.match(/variant="bodyReadable"/g) || []).length, 2, 'visible bio and hidden line measurement use the original tier');
  assert.match(brandHeaderSource, /variant="brandProfileTitle" tone="inverse"/);
  assert.match(brandHeaderSource, /variant="brandProfileStatLabel"\s+tone="default"[\s\S]{0,250}\{stat.label\}/);
  for (const label of ['Patches', 'Designs', 'Threads', 'Reviews']) assert.ok(catalogSource.includes(`'${label}'`));
  assert.match(brandHeaderSource, /variant="statValue"[\s\S]{0,250}\{stat.value\}/, 'count treatment is unaffected');

  // The avatar edit affordance is a bare glyph, not a filled purple disc, and it
  // sits in the bottom-RIGHT corner.
  assert.doesNotMatch(
    brandHeaderSource,
    /styles\.avatarEditBadge, \{ backgroundColor: theme\.colors\.primary/,
  );
  assert.match(brandHeaderSource, /avatarEditBadge:[\s\S]*?right: tokens\.spacing\.xs/);
  assert.match(brandHeaderSource, /avatarEditGlyph:[\s\S]*?textShadowColor/);
  // An owner with no location gets an actionable hint, not a silently absent row.
  assert.match(brandHeaderSource, /📍 Add your location/);
  assert.match(brandHeaderSource, /title="Share" size="md" variant="neutralOutline"/);
  assert.match(brandHeaderSource, /title="Edit Profile"\s+size="md"\s+variant="secondary"/);
  assert.match(brandHeaderSource, /variant="body" tone="default" numberOfLines=\{1\} style=\{styles\.locationText\}/);
  // The contact variants retain the semibold face; only email, website and QR use small.
  assert.match(brandHeaderSource, /variant=\{item\.isWebsite \|\| item\.label\.trim\(\)\.toLowerCase\(\) === 'email' \? 'small' : 'body'\}/);
  assert.match(brandHeaderSource, /variant="small"\s+tone="default"\s+numberOfLines=\{1\}\s+maxFontSizeMultiplier=\{1\.6\}\s+style=\{styles\.contactLine\}>\s*QR code/);
  assert.match(brandHeaderSource, /contactActionRow: \{\s*minHeight: tokens\.typography\.body\.lineHeight/);
  assert.doesNotMatch(brandHeaderSource, /QR code[\s\S]{0,80}tone="primary"/);
  // The invariant is "a marker, then a body-toned label" — NOT which library
  // draws the marker. This used to pin `<FontAwesome5 name="qrcode">`, so it
  // failed the moment the contact rows moved to emoji markers under Rule 5
  // even though the behaviour it exists to protect was unchanged.
  assert.match(brandHeaderSource, /🔳[\s\S]{0,220}tone="default"/);
  // Rule 5 applies to this file as a whole: no icon-library glyphs at all.
  assert.doesNotMatch(brandHeaderSource, /<(FontAwesome5?|MaterialIcons)\b/);

  const loadPolicyModule = (rel) => {
    const file = path.join(repoRoot, rel);
    const sandbox = { module: { exports: {} }, require: createScriptRequire({ repoRoot }) };
    sandbox.exports = sandbox.module.exports;
    vm.runInNewContext(compile(file), sandbox, { filename: file });
    return sandbox.module.exports;
  };
  const { catalogNameVerificationBadge, catalogSecondaryBadges } = loadPolicyModule('src/utils/catalogVerificationBadge.ts');
  const withStore = [{variant:'brand_verified',accessibilityLabel:'Verified brand'}, {variant:'store_open_verified',accessibilityLabel:'Verified store open'}];
  assert.equal(catalogNameVerificationBadge(withStore).variant, 'brand_verified');
  assert.equal(catalogSecondaryBadges(withStore).length, 0, 'no duplicate seal or availability under the location');
  assert.equal(catalogNameVerificationBadge([{variant:'store_verified',accessibilityLabel:'Verified store'}]).accessibilityLabel, 'Verified store');
  assert.equal(catalogNameVerificationBadge([{variant:'store_open_unverified'}]), undefined, 'open is not verification');
  assert.equal(catalogNameVerificationBadge([{variant:'pending_verification'}]), undefined, 'pending is not verification');
  assert.match(brandHeaderSource, /styles\.bannerNameRow[\s\S]{0,420}<ProfileBadge badge=\{nameVerification\}/, 'identity seal is in the actual name row');
  assert.match(brandHeaderSource, /catalogSecondaryBadges\(badges\)/, 'secondary rail excludes identity and availability duplicates');
  const statusRequire = createScriptRequire({repoRoot,mocks:{
    react: { __esModule:true, default:renderReact, ...renderReact },
    'react-native': { View:'View', StyleSheet:{create:s=>s} },
    '@/components/icons/AruIcon': {AruIcon:()=>null},
    '@/components/ui/AppBadge': {AppBadge:()=>null,getStoreBadgeModel:()=>({})},
    '@/components/ui/VerifiedSeal': {VerifiedSeal:()=>null,EmailVerifiedTick:()=>null,SEAL_HEADER_SIZE:24},
    '@/src/styles/tokens': {tokens:{spacing:{xs:4,sm:8}}},
  }});
  const { getStoreStatusBadge, resolveStoreTabAvailability } = statusRequire('@/components/catalog/ProfileBadge');
  assert.equal(resolveStoreTabAvailability('OPEN', true), 'Open');
  assert.equal(resolveStoreTabAvailability('OPEN', false), 'Closed', 'explicit closed cannot show green');
  assert.equal(resolveStoreTabAvailability('CLOSED', true), 'Closed');
  assert.equal(resolveStoreTabAvailability('PENDING_VERIFICATION', true), 'Limited');
  assert.equal(resolveStoreTabAvailability('LIMITED', true), 'Limited');
  assert.equal(getStoreStatusBadge('LIMITED', true, false), null, 'limited must never be presented as an open profile badge');
  assert.equal(resolveStoreTabAvailability(undefined, undefined), undefined, 'unknown never invents a green dot');

  const { warmReadDisposition } = loadPolicyModule('src/query/warmReadPolicy.ts');
  const { refreshCatalogQueries } = loadPolicyModule('src/query/catalogFreshness.ts');
  const { stripCatalogSnapshotCapabilities } = loadPolicyModule('src/query/catalogSnapshotPolicy.ts');
  const synthetic = { clientState: { queries: [{
    queryKey: ['brand', 'collections', 'a'], state: { data: [{ coverFileId: 'file', coverImage: 'https://example.invalid/item?sig=fake' }] },
  }] } };
  const scrubbed = stripCatalogSnapshotCapabilities(synthetic, (url) => url.includes('?sig='));
  assert.equal(scrubbed.clientState.queries[0].state.data[0].coverImage, null);
  assert.equal(scrubbed.clientState.queries[0].state.data[0].coverFileId, 'file');
  assert.match(synthetic.clientState.queries[0].state.data[0].coverImage, /sig=/, 'in-memory data is unaffected');
  const { queryKeys, isPersistableWiezQueryKey } = loadPolicyModule('src/query/queryKeys.ts');
  assert.equal(isPersistableWiezQueryKey(queryKeys.brand.profile('same', 'viewer')), false);
  assert.equal(isPersistableWiezQueryKey(queryKeys.store.brandProducts('same', { owner: true })), false);
  assert.equal(isPersistableWiezQueryKey(queryKeys.brand.collections('same')), false);
  for (const hasData of [true, false]) {
    assert.equal(warmReadDisposition({ hasData, pending: true, error: null }), hasData ? 'content' : 'loading');
    assert.equal(warmReadDisposition({ hasData, pending: false, error: new Error('offline') }), hasData ? 'content' : 'error');
    for (const status of [401, 403]) {
      assert.equal(warmReadDisposition({ hasData, pending: false, error: { response: { status } } }), 'error');
    }
  }
  const focusCalls = [];
  const client = {
    refetchQueries: (...params) => focusCalls.push(['read', ...params]),
    invalidateQueries: (...params) => focusCalls.push(['invalidate', ...params]),
  };
  await refreshCatalogQueries(client, 'owner', 'route', true);
  assert.equal(focusCalls.length, 2);
  assert.ok(focusCalls.every(([kind, filter, options]) => kind === 'read' && filter.stale && filter.type === 'active' && !options.cancelRefetch));
  focusCalls.length = 0;
  await refreshCatalogQueries(client, 'owner', 'route');
  assert.ok(focusCalls.length === 2 && focusCalls.every(([kind]) => kind === 'invalidate'));
  focusCalls.length = 0;
  await refreshCatalogQueries(client, null, 'route');
  assert.equal(focusCalls.length, 1, 'cold offline profile retry must not wait for the owner it resolves');
  assert.deepEqual(Array.from(focusCalls[0][1].queryKey), ['brand','profile','route']);
  assert.equal(warmReadDisposition({ hasData:false, pending:false, error:null }), 'error', 'unknown is not empty');
  assert.match(catalogSource, /const canonicalStoreBrandId = effectiveProfile\?\.id/);
  assert.match(catalogSource, /<BrandReviewsTab key=\{profileViewerScope\} brandId=\{canonicalStoreBrandId\}/);
  assert.match(catalogSource, /<BrandShopTab\s+key=\{[^\n]+\}\s+brandId=\{canonicalStoreBrandId\}/);

  // --- Brand profile save: the payload the API will actually accept ---------
  //
  // Both halves of this were 400s in the field: `@IsUrl()` rejects a bare
  // handle, and `@ArrayMaxSize(BRAND_PROFILE_TAG_LIMIT)` rejects the 8th tag.
  const { normalizeSocialLink, ensureHttps, parseBrandOutboundLink } = loadSocialLinks();

  assert.equal(normalizeSocialLink('instagram', '@maisonvant'), 'https://instagram.com/maisonvant');
  assert.equal(normalizeSocialLink('instagram', 'maisonvant'), 'https://instagram.com/maisonvant');
  assert.equal(normalizeSocialLink('twitter', '@maison'), 'https://x.com/maison');
  assert.equal(normalizeSocialLink('facebook', 'maison.vant'), 'https://facebook.com/maison.vant');
  assert.equal(normalizeSocialLink('website', 'maisonvant.com'), 'https://maisonvant.com');
  // Already-absolute URLs pass through untouched.
  assert.equal(
    normalizeSocialLink('instagram', 'https://instagram.com/maisonvant'),
    'https://instagram.com/maisonvant',
  );
  // Empty stays undefined: the DTO field is optional and '' fails @IsUrl().
  assert.equal(normalizeSocialLink('website', '   '), undefined);
  assert.equal(normalizeSocialLink('website', null), undefined);
  assert.equal(ensureHttps('wiez.com'), 'https://wiez.com');
  assert.equal(parseBrandOutboundLink('instagram', 'https://example.org/maker'), null);
  assert.equal(parseBrandOutboundLink('facebook', 'http://facebook.com/maker'), null);
  assert.equal(parseBrandOutboundLink('website', 'example.org/maker').hostname, 'example.org');
  assert.match(brandHeaderSource, /Alert\.alert\('Leaving ARu'/);
  assert.match(brandHeaderSource, /item\.hostname \+ ' · External site'/);
  for (const platform of ['instagram', 'facebook', 'twitter']) {
    const value = normalizeSocialLink(platform, '@handle');
    assert.ok(/^https?:\/\//i.test(value), `${platform} must normalize to an absolute URL`);
  }

  // The mobile tag cap must equal the API's, or the save 400s with no field hint.
  const brandTagsSource = fs.readFileSync(brandTagsPath, 'utf8');
  const mobileTagLimit = Number(
    /BRAND_TAG_SELECTION_LIMIT\s*=\s*(\d+)/.exec(brandTagsSource)?.[1],
  );
  assert.ok(Number.isInteger(mobileTagLimit), 'mobile BRAND_TAG_SELECTION_LIMIT must be a number');
  if (fs.existsSync(brandTagDtoPath)) {
    const apiTagLimit = Number(
      /BRAND_PROFILE_TAG_LIMIT\s*=\s*(\d+)/.exec(fs.readFileSync(brandTagDtoPath, 'utf8'))?.[1],
    );
    assert.equal(mobileTagLimit, apiTagLimit);
  } else {
    assert.ok(!process.env.CONTRACT_BACKEND_ROOT, 'Explicit backend checkout must contain the brand DTO');
    console.log('  (skipped API tag-cap parity — backend checkout is absent)');
  }

  const editProfileSource = fs.readFileSync(editProfilePath, 'utf8');
  assert.match(editProfileSource, /buildBrandLocationPatch\(form, baseline\)/);
  assert.match(editProfileSource, /selectBrandCountry\(form\.brandCountry, value\)/);
  assert.match(editProfileSource, /selectBrandState\(form\.brandState, value\)/);
  assert.match(editProfileSource, /Alert\.alert\('Change brand country\?'/);
  assert.match(editProfileSource, /socialProfilePatch\(form,baseline\)/);
  assert.match(editProfileSource, /socialFacebook: normalizeSocialLink\('facebook'/);
  assert.match(editProfileSource, /socialProfileFieldError\('socialTwitter', form, baseline\)/);
  assert.match(editProfileSource, /socialProfileFieldError\('socialWebsite', form, baseline\)/);
  assert.match(editProfileSource, /brandTags: form\.brandTags\.slice\(0, BRAND_TAG_SELECTION_LIMIT\)/);
  assert.match(editProfileSource, /maxSelected=\{BRAND_TAG_SELECTION_LIMIT\}/);
  // A 400 must name the field, not hide behind a generic failure line.
  assert.match(editProfileSource, /function getProfileSaveErrorMessage/);
  assert.match(editProfileSource, /toast\.error\(getProfileSaveErrorMessage\(error\)\)/);
  // The tags sheet carries no explanatory subtitle.
  assert.doesNotMatch(editProfileSource, /Pick the specialties that describe this brand/);

  // --- Store setup gating ---------------------------------------------------
  //
  // A brand mid-setup is offered setup, never a store it does not have, and the
  // Studio re-checks on entry so a deep link cannot bypass the menu.
  assert.match(catalogSource, /storeSetupComplete === false/);
  assert.match(catalogSource, /title: 'Set up store'/);
  assert.match(catalogSource, /key: 'store',[\s\S]{0,120}title: 'Studio',[\s\S]{0,100}topLevelNavigate\('\/studio' as any\)/, 'workspace entry uses the destination name Studio');
  assert.doesNotMatch(catalogSource, /title: 'Store',[\s\S]{0,100}topLevelNavigate\('\/studio' as any\)/);
  // `essentials`, NOT `setup`. Store setup is two phases — Essentials, then the
  // creation wizard — and `setup` is the wizard alone. Pointing there skipped
  // phase one outright: every brand began setup on the Social step having never
  // been asked for their essentials. Essentials forwards to the wizard itself
  // when it is already complete, so it is the correct entry from any state.
  assert.match(catalogSource, /routeKey: 'essentials'/);
  assert.doesNotMatch(catalogSource, /routeKey: 'setup'/);

  const studioSource = fs.readFileSync(studioWebViewPath, 'utf8');
  assert.match(studioSource, /STORE_SETUP_EXEMPT_ROUTES = new Set<StudioRouteKey>\(\['setup', 'essentials'\]\)/);
  assert.match(
    studioSource,
    /storeSetupComplete === false && !STORE_SETUP_EXEMPT_ROUTES\.has\(resolvedRouteKey\)/,
  );
  // The gate sits AHEAD of the warm-session shortcut, otherwise an island hop
  // reaches a gated route through an already-booted WebView.
  assert.ok(
    studioSource.indexOf('STORE_SETUP_EXEMPT_ROUTES.has(resolvedRouteKey)') <
      studioSource.indexOf('// Warm session: island tab switch'),
    'store setup gate must run before the warm-session shortcut',
  );
  // An unknown status must never lock out a brand whose store is live.
  const hiddenWarmGate = 'if (!isFocusedRef.current && storeSetupComplete !== true) return;';
  assert.ok(studioSource.includes(hiddenWarmGate), 'unknown setup only fences hidden preload');
  assert.doesNotMatch(studioSource.replace(hiddenWarmGate, ''), /storeSetupComplete !== true/);

  /*
    The canonical owner id comes from the fetched profile, not from the route.

    A brand is reachable under two ids — `/brands/:id` resolves by OWNER USER
    id while the DTO's `id` is the brand id (the dual-id note in
    `src/auth/brandAccess.ts`). The collections, products and reviews
    endpoints key on the canonical one, so deriving the owner id from the route
    param worked only when the route happened to carry that id, and the Shop
    and Reviews tabs came up empty the rest of the time — on other brands and
    on the account's own catalogue.
  */
  assert.match(
    catalogSource,
    /const collectionOwnerId = queriedProfile\?\.id \?\? heldProfile\?\.id \?\? sessionCatalogOwnerId/,
    'the canonical owner id comes from the current profile or a verified active owner session',
  );

  assert.match(catalogSource, /isOwner && onOwnerCatalogRoot && activeBrandId[\s\S]*isBrandOwner\(user, activeBrandId\)/);
  assert.match(catalogSource, /catalogIdentityReady = !profileDenied && Boolean\(collectionOwnerId\)/);
  const catalogCoverSource = fs.readFileSync(path.join(__dirname, '..', 'components', 'catalog', 'CollectionCard.tsx'), 'utf8');
  assert.match(catalogCoverSource, /!coverUri && !showCoverSkeleton/);
  assert.match(catalogCoverSource, /coverAttempt\.current\?\.key === coverKey/);

  /*
    And the queried profile is never re-checked by id.

    `useBrandProfileQuery` is keyed on `targetBrandId` with no
    `placeholderData` and no `keepPreviousData`, so its data is for the current
    key or it is `undefined`. An id comparison on top of that guarantee adds
    nothing and rejects every brand reached by its other id, which is what
    stopped `setProfile` from ever running for a visited brand.

    The held-state gate is a different thing and must stay: that is the one
    that can actually leak another brand's catalogue across a param change.
  */
  assert.doesNotMatch(
    catalogSource,
    /if \(data && !profileIsForTarget\(data, targetBrandId, user\)\) return;/,
    'queried profile data must not be gated on an id comparison',
  );
  assert.match(
    catalogSource,
    /const heldProfile = heldProfileScope\.current === profileViewerScope && profileIsForTarget\(profile, targetBrandId, user\)/,
    'the held profile must still be gated, or another brand leaks across a param change',
  );

  // One "Pending", not two (owner, Nov 2026: "two buttons or links under the
  // location that reads pending"): a store held for verification and a
  // verification under review are the same fact.
  const pendingBadgeSource = fs.readFileSync(path.join(repoRoot, 'components', 'catalog', 'ProfileBadge.tsx'), 'utf8');
  assert.match(
    pendingBadgeSource,
    /if \(storeStatus && !badges\.some\(\(badge\) => badge\.variant === storeStatus\.variant\)\) \{\s*badges\.push\(storeStatus\);/,
    'the store status badge is not pushed when that variant is already there',
  );

  const ownerCardPresentationPath = path.join(repoRoot, 'src','utils','catalogOwnerCardPresentation.ts');
  const ownerCardModule = {exports:{}};
  vm.runInNewContext(compile(ownerCardPresentationPath), {module:ownerCardModule,exports:ownerCardModule.exports,require:createScriptRequire({repoRoot})}, {filename:ownerCardPresentationPath});
  const {getCatalogOwnerCardLayout,getOwnerCatalogAvailabilityLabel} = ownerCardModule.exports;
  for (const width of [140,180,260]) {
    const geometry=getCatalogOwnerCardLayout(width);
    assert.equal(geometry.imageHeight,Math.round(width*1.25));
    assert.equal(geometry.cardHeight,geometry.imageHeight+geometry.footerHeight);
    assert.ok(geometry.footerHeight>=84);
  }
  assert.equal(getOwnerCatalogAvailabilityLabel({stock:5,acceptsOrders:false}), '⏸️ Orders off');
  assert.equal(getOwnerCatalogAvailabilityLabel({stock:0,customOrderEnabled:false}), '⚠️ Out');
  assert.equal(getOwnerCatalogAvailabilityLabel({stock:0,customOrderEnabled:true}), '📐 Custom');
  assert.equal(getOwnerCatalogAvailabilityLabel({stock:2,discountLabel:'-20%'}), '-20%');
  assert.equal(getOwnerCatalogAvailabilityLabel({stock:3}), '🛍️ In stock');
  assert.match(catalogCoverSource,/ownerTextBelow = isOwner && !collection\.clientStatus/);
  assert.match(catalogCoverSource,/testID=\{ownerTextBelow \? "owner-card-metadata-below" : "public-card-metadata-below"\}/);
  assert.match(catalogCoverSource,/onDarkStage=\{!textBelow\}/);
  const shopSource=fs.readFileSync(path.join(repoRoot,'components','catalog','BrandShopTab.tsx'),'utf8');
  assert.match(shopSource,/actionLabel=\{isOwner \? 'Edit' : BAG_IT_LABEL\}/);
  assert.match(shopSource,/actionDisabled=\{!isOwner &&/);
  const gridSource=fs.readFileSync(path.join(repoRoot,'components','catalog','CollectionsGrid.tsx'),'utf8');
  assert.match(gridSource,/CollectionCardSkeleton[^\n]+isOwner=\{isOwner\}/);
  assert.match(gridSource,/estimatedCardHeight=\{isOwner \? getCatalogOwnerCardLayout/);

  assert.match(editProfileSource, /External social and website links/);
  assert.match(editProfileSource, /Facebook profile or page URL/);
  assert.equal((editProfileSource.match(/restingUnderline/g) || []).length, 4);
  const sharedInput = fs.readFileSync(path.join(repoRoot,'components','ui','Input.tsx'),'utf8');
  assert.match(sharedInput, /const restingOutline = isUnderline && restingUnderline && rest\.editable !== false/);
  assert.match(sharedInput, /const showFieldRing = !isBare && hasError;/, 'profile fields show an outline only for errors; focus scales the field instead; bare fields retain their parent container');
  assert.doesNotMatch(sharedInput,/focusRule:|borderBottomWidth/);
  require('./test-catalog-view-stability-postapk.cjs');
  console.log('Brand profile contract tests passed.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
