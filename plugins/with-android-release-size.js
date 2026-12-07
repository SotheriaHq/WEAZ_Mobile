const fs = require('fs');
const path = require('path');
const { withDangerousMod, withGradleProperties } = require('expo/config-plugins');

const RELEASE_SIZE_PROPERTIES = {
  reactNativeArchitectures: process.env.WIEZ_ANDROID_ARCHS || 'armeabi-v7a,arm64-v8a',
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enableShrinkResourcesInReleaseBuilds': 'true',
  'android.enablePngCrunchInReleaseBuilds': 'true',
  'expo.useLegacyPackaging': 'true',
};

const KEEP_RULES_MARKER = '# @generated wiez-release-size keep rules';
const KEEP_RULES = `
${KEEP_RULES_MARKER}
# Credential Manager loads its Play Services provider by reflection (passkeys).
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }
`;

function withReleaseSizeProperties(config) {
  return withGradleProperties(config, (gradle) => {
    for (const [key, value] of Object.entries(RELEASE_SIZE_PROPERTIES)) {
      const existing = gradle.modResults.find(
        (item) => item.type === 'property' && item.key === key,
      );
      if (existing) existing.value = value;
      else gradle.modResults.push({ type: 'property', key, value });
    }
    return gradle;
  });
}

function withReleaseKeepRules(config) {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const file = path.join(modConfig.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (!current.includes(KEEP_RULES_MARKER)) {
        fs.writeFileSync(file, `${current.trimEnd()}\n${KEEP_RULES}`);
      }
      return modConfig;
    },
  ]);
}

module.exports = function withAndroidReleaseSize(config) {
  return withReleaseKeepRules(withReleaseSizeProperties(config));
};
