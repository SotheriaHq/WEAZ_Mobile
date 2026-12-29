const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const {createScriptRequire}=require('./helpers/mobile-script-require');
const root=path.resolve(__dirname,'..');
const fixture=createScriptRequire({repoRoot:root});
const {parseBrandSocialProfileInput:p,socialProfilePatch:patch,socialProfileFieldError:error}=fixture('@/src/utils/brandSocialProfileInput');
for(const [platform,input,expected] of [
 ['instagram','@facebook.com','https://instagram.com/facebook.com'],
 ['instagram','@instagram.com','https://instagram.com/instagram.com'],
 ['tiktok','@instagram.com','https://tiktok.com/@instagram.com'],
 ['instagram','@Maker.ng','https://instagram.com/Maker.ng'],
 ['instagram','https://www.instagram.com/Maker.ng/?igsh=test#bio','https://instagram.com/Maker.ng'],
 ['instagram','instagram.com/maker','https://instagram.com/maker'],
 ['twitter','https://mobile.twitter.com/Brand_1?ref=share','https://x.com/Brand_1'],
 ['twitter','@Brand_1','https://x.com/Brand_1'],
 ['tiktok','https://www.tiktok.com/@maker.ng/?from=web','https://tiktok.com/@maker.ng'],
 ['tiktok','maker','https://tiktok.com/@maker'],
 ['website','www.maker.ng','https://www.maker.ng'],
 ['website','https://maker.ng/collections?colour=red','https://maker.ng/collections?colour=red'],
]) assert.equal(p(platform,input),expected);
for(const [platform,input] of [
 ['instagram','facebook.com'],
 ['instagram','instagram.com'],
 ['tiktok','instagram.com'],
 ['tiktok','@atelier..qa'],
 ['tiktok','https://tiktok.com/@atelier..qa'],
 ['tiktok','https://instagram.com/atelierqa'],
 ['twitter','@instagram.com'],
 ['twitter','https://tiktok.com/@atelierqa'],
 ['instagram','https://instagram.com/p/post'],['instagram','https://instagram.com/reels'],['instagram','https://instagram.com/p/../maker'],
 ['instagram','https://instagram.com/%6daker'],['instagram','https://instagram.com:443/maker'],['instagram','https://instagram.com.evil.com/maker'],
 ['instagram','https://instagram.com@evil.com/maker'],['instagram','https://@instagram.com/maker'],['instagram','https://twitter.com/maker'],['instagram','twitter.com'],['instagram','@a..b'],
 ['twitter','https://x.com/maker/status/1'],['twitter','https://x.com/intent'],['twitter','@name.with.dot'],['twitter','@sixteencharacters'],
 ['tiktok','https://vm.tiktok.com/short'],['tiktok','https://tiktok.com/maker'],['tiktok','https://tiktok.com/@maker/video/1'],['tiktok','@name.'],
 ['website','http://maker.ng'],['website','https://192.168.1.10'],['website','https://brand.local'],['website','https://xn--e1afmkfd.xn--p1ai'],
 ['website','https://maker.ng@localhost'],['website','https://maker.ng:443/private'],['website','https://brand.ng\\@private.local'],
]) assert.equal(p(platform,input),null,platform+' '+input);
const historical={socialInstagram:'https://instagram.com/p/old-post',socialTwitter:'https://x.com/old/status/1',socialWebsite:''};
const asPlain=x=>JSON.parse(JSON.stringify(x));
assert.deepEqual(asPlain(patch(historical,historical)),{});
assert.equal(error('socialInstagram',historical,historical),undefined);
assert.deepEqual(asPlain(patch({...historical,socialInstagram:''},historical)),{socialInstagram:null});
assert.deepEqual(asPlain(patch({...historical,socialInstagram:'@maker'},historical)),{socialInstagram:'https://instagram.com/maker'});
assert.ok(error('socialInstagram',{...historical,socialInstagram:'https://instagram.com/p/new'},historical));
assert.throws(()=>patch({...historical,socialInstagram:'https://instagram.com/p/new'},historical));
const form=fs.readFileSync(path.join(root,'app/(tabs)/catalog/edit-profile.tsx'),'utf8');
assert.match(form,/if \(invalidSocial\).*return false/);assert.match(form,/socialProfilePatch\(form,baseline\)/);
assert.match(form,/socialFacebook: normalizeSocialLink\('facebook'/);
console.log('PASS identical B280 format cases, changed-only canonical patch, explicit clear, existing historical and Facebook behavior preserved');
