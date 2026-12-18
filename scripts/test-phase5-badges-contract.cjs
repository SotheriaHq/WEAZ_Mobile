const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');

function run() {
  const ts = require('typescript');
  const helperSource = fs.readFileSync(path.join(repoRoot, 'src', 'utils', 'catalogVerificationBadge.ts'), 'utf8');
  const code = ts.transpileModule(helperSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const loaded = { exports: {} };
  new Function('module', 'exports', code)(loaded, loaded.exports);
  const badge = loaded.exports.resolveCatalogVerificationBadges;
  const approved = { verificationStatus: 'APPROVED', verified: true, isStoreOpen: true, storeStatus: 'OPEN' };
  const hidden = { brandVerified: false, storeVerified: false };
  assert.deepStrictEqual(badge({ ...approved, verificationBadgeVisible: false }), hidden);
  assert.deepStrictEqual(badge({ ...approved, verificationBadgeVisible: false, storeStatus: 'CLOSED' }), hidden);
  assert.deepStrictEqual(badge({ ...approved, storeStatus: 'CLOSED' }), hidden);
  assert.deepStrictEqual(badge({ ...approved, isStoreOpen: false }), hidden);
  assert.deepStrictEqual(badge({ ...approved, verificationStatus: 'REVOKED' }), hidden);
  assert.deepStrictEqual(badge({ verificationStatus: 'APPROVED' }), hidden);
  assert.deepStrictEqual(badge({ ...approved, verificationBadgeVisible: true }), { brandVerified: true, storeVerified: false });
  assert.deepStrictEqual(badge({ ...approved, verificationBadgeVisible: null, verified: false }), { brandVerified: false, storeVerified: true });
  const catalog = fs.readFileSync(path.join(repoRoot, 'app', '(tabs)', 'catalog', 'index.tsx'), 'utf8');
  assert.ok(catalog.includes('...resolveCatalogVerificationBadges(effectiveProfile)'));

  const verifiedSealPath = path.join(repoRoot, 'components', 'ui', 'VerifiedSeal.tsx');
  const appBadgePath = path.join(repoRoot, 'components', 'ui', 'AppBadge.tsx');
  const profileBadgePath = path.join(repoRoot, 'components', 'catalog', 'ProfileBadge.tsx');
  const tierBadgePath = path.join(repoRoot, 'components', 'badges', 'SubscriptionTierBadge.tsx');
  const subsPagePath = path.join(repoRoot, 'app', 'settings', 'subscriptions.tsx');
  const brandHeaderPath = path.join(repoRoot, 'components', 'catalog', 'BrandProfileHeader.tsx');

  const verifiedSealSrc = fs.readFileSync(verifiedSealPath, 'utf8');
  const appBadgeSrc = fs.readFileSync(appBadgePath, 'utf8');
  const profileBadgeSrc = fs.readFileSync(profileBadgePath, 'utf8');
  const tierBadgeSrc = fs.readFileSync(tierBadgePath, 'utf8');
  const subsSrc = fs.readFileSync(subsPagePath, 'utf8');
  const brandHeaderSrc = fs.readFileSync(brandHeaderPath, 'utf8');

  // 1. Canonical verification & store status seals with legible >= 20px floor & email tick separation
  assert.match(verifiedSealSrc, /MIN_LEGIBLE_SIZE\s*=\s*20/);
  assert.match(verifiedSealSrc, /<AruIcon name="verification-seal"/);
  assert.match(verifiedSealSrc, /'store-open'/);
  assert.match(verifiedSealSrc, /'store-closed'/);
  assert.match(verifiedSealSrc, /'store-limited'/);
  assert.match(verifiedSealSrc, /export function EmailVerifiedTick/);
  assert.doesNotMatch(verifiedSealSrc, /M22\.5 12\.5c0-1\.58/, 'Legacy hand-drawn SVG seal path must not return');

  // 2. ProfileBadge routes verification -> VerifiedSeal, email -> EmailVerifiedTick, store status -> canonical AruIcon iconNode
  assert.match(profileBadgeSrc, /brand_verified:\s*'brand'/);
  assert.match(profileBadgeSrc, /email_verified/);
  assert.match(profileBadgeSrc, /STATUS_ICON_BY_VARIANT/);
  assert.match(profileBadgeSrc, /store_open_verified:\s*\{\s*name:\s*'store-open'/);
  assert.match(profileBadgeSrc, /store_closed_verified:\s*\{\s*name:\s*'store-closed'/);
  assert.match(profileBadgeSrc, /pending_verification:\s*\{\s*name:\s*'store-limited'/);
  assert.match(profileBadgeSrc, /iconNode=\{resolvedIconNode\}/);

  // 3. AppBadge supports vector iconNode and non-truncating text wrapping
  assert.match(appBadgeSrc, /iconNode\?:\s*React\.ReactNode/);
  assert.match(appBadgeSrc, /<AruIcon name="store-open"/);
  assert.match(appBadgeSrc, /<AruIcon name="store-closed"/);
  assert.match(appBadgeSrc, /<AruIcon name="store-limited"/);
  assert.doesNotMatch(appBadgeSrc, /numberOfLines=\{1\}/, 'Anti-truncation rule: AppBadge must wrap instead of clipping to 1 line');

  // 4. BrandProfileHeader uses StoreStatusSeal (open/closed/limited) and BrandBadgeRail
  assert.match(brandHeaderSrc, /<StoreStatusSeal status=\{sealStatus\}/);
  assert.match(brandHeaderSrc, /<BrandBadgeRail badges=\{secondaryBadges\}/);

  // 5. SubscriptionTierBadge enforces tier mapping and safe THREAD/unknown fallback without implying verification
  assert.match(tierBadgeSrc, /CREATIVE_FREE:\s*\{[\s\S]*?iconName:\s*'creative-free'/);
  assert.match(tierBadgeSrc, /ASO_OKE:\s*\{[\s\S]*?iconName:\s*'aso-oke'/);
  assert.match(tierBadgeSrc, /ARU:\s*\{[\s\S]*?iconName:\s*'aru'/);
  assert.match(tierBadgeSrc, /IGWE:\s*\{[\s\S]*?iconName:\s*'igwe'/);
  assert.match(tierBadgeSrc, /THREAD:\s*\{[\s\S]*?iconName:\s*null/);
  assert.match(tierBadgeSrc, /normalizedKey:\s*normalized\s*\|\|\s*'UNKNOWN'[\s\S]*?iconName:\s*null/);
  assert.doesNotMatch(tierBadgeSrc, /verification-seal/, 'Membership tier badge must never imply verification');

  // 6. Mobile subscriptions page uses SubscriptionTierBadge instead of emoji POPULARS / COUTURE
  assert.match(subsSrc, /import \{ SubscriptionTierBadge \} from '@\/components\/badges\/SubscriptionTierBadge'/);
  assert.match(subsSrc, /<SubscriptionTierBadge tierKey="CREATIVE_FREE"/);
  assert.match(subsSrc, /<SubscriptionTierBadge[\s\S]*?tierKey=\{plan\.tierKey\}/);
  assert.doesNotMatch(subsSrc, /⭐ POPULAR/);
  assert.doesNotMatch(subsSrc, /👑 COUTURE/);

  console.log('PASS Mobile Phase 5 verification, store availability & membership tier badges contract.');
}

run();
