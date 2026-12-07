const assert = require('assert');
const fs = require('fs');
const path = require('path');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '10.0.2.2']);

function isPrivateOrLoopbackHost(hostname) {
  const normalized = String(hostname ?? '').trim().toLowerCase();
  if (!normalized) return false;
  if (LOCAL_HOSTS.has(normalized) || normalized === 'host.docker.internal') return true;
  if (/^10\./.test(normalized)) return true;
  if (/^192\.168\./.test(normalized)) return true;
  if (/^169\.254\./.test(normalized)) return true;
  const octets = normalized.split('.');
  if (octets.length === 4 && octets.every((part) => /^\d+$/.test(part))) {
    const first = Number(octets[0]);
    const second = Number(octets[1]);
    if (first === 172 && second >= 16 && second <= 31) return true;
  }
  return false;
}

function buildCandidates({ configuredUrl, platform, isPhysicalDevice, expoHost }) {
  const candidates = [configuredUrl];
  const parsed = new URL(configuredUrl);
  const primaryHost = parsed.hostname;
  const privateOrLoopback = isPrivateOrLoopbackHost(primaryHost);

  const withHost = (host) => {
    const next = new URL(configuredUrl);
    next.hostname = host;
    return next.toString().replace(/\/$/, '');
  };
  const push = (url) => {
    if (!candidates.includes(url)) candidates.push(url);
  };

  if (platform === 'android') {
    if (expoHost && expoHost !== primaryHost && privateOrLoopback) push(withHost(expoHost));
    if (!isPhysicalDevice && privateOrLoopback) {
      push(withHost('10.0.2.2'));
      push(withHost('127.0.0.1'));
      push(withHost('localhost'));
    }
  } else {
    if (expoHost && expoHost !== primaryHost && privateOrLoopback) push(withHost(expoHost));
    if (privateOrLoopback) push(withHost('localhost'));
  }

  return candidates;
}

for (const platform of ['android', 'ios']) {
  for (const isPhysicalDevice of [true, false]) {
    const candidates = buildCandidates({
      configuredUrl: 'https://api.weaz.me',
      platform,
      isPhysicalDevice,
      expoHost: '192.168.0.158',
    });
    assert.deepStrictEqual(
      candidates,
      ['https://api.weaz.me'],
      `remote host gained fallbacks on ${platform} (physical=${isPhysicalDevice})`,
    );
  }
}

const localEmulator = buildCandidates({
  configuredUrl: 'http://192.168.0.158:3040',
  platform: 'android',
  isPhysicalDevice: false,
  expoHost: '192.168.0.158',
});
assert.ok(
  localEmulator.some((url) => url.includes('10.0.2.2')),
  'android emulator lost its 10.0.2.2 fallback for a local dev server',
);
assert.ok(
  localEmulator.length > 1,
  'local dev server should keep loopback fallbacks',
);

const localPhysical = buildCandidates({
  configuredUrl: 'http://192.168.0.158:3040',
  platform: 'android',
  isPhysicalDevice: true,
  expoHost: '192.168.0.158',
});
assert.ok(
  !localPhysical.some((url) => url.includes('127.0.0.1') || url.includes('10.0.2.2')),
  'physical device gained loopback candidates',
);

function assertMatchesSource() {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'api', 'httpClient.ts'),
    'utf8',
  );
  assert.ok(
    /!runningOnPhysicalDevice && privateOrLoopback/.test(source),
    'httpClient no longer guards the emulator fallbacks on privateOrLoopback',
  );
  assert.ok(
    /if \(privateOrLoopback\) \{\s*\n\s*pushUniqueCandidate\(candidates, buildBaseUrlWithHost\(configuredUrl, 'localhost'\)\);/.test(
      source,
    ),
    'httpClient no longer guards the iOS localhost fallback on privateOrLoopback',
  );
}

assertMatchesSource();

console.log(
  'base url candidate contract passed (remote hosts get no loopback fallbacks; local dev servers keep theirs)',
);
