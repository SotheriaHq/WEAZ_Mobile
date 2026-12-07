const fs = require('node:fs');
const path = require('node:path');
const appJson = require('./app.json');
const appLinkPaths = require('./src/navigation/appLinkPaths.json');

function readString(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

module.exports = ({ config } = {}) => {
  const baseConfig = {
    ...(config ?? {}),
    ...appJson.expo,
  };
  const easProjectId = readString(process.env.EXPO_PUBLIC_EAS_PROJECT_ID);
  const extra = {
    ...(baseConfig.extra ?? {}),
  };

  if (easProjectId) {
    extra.eas = {
      ...(extra.eas ?? {}),
      projectId: easProjectId,
    };
  }

  return {
    ...baseConfig,

    android: {
      ...(baseConfig.android ?? {}),
      package: readString(process.env.EXPO_PUBLIC_ANDROID_PACKAGE) ?? 'com.wiez.wiez',
      ...withGoogleServicesFile(baseConfig.android?.googleServicesFile),
      intentFilters: withAppLinkIntentFilters(baseConfig.android?.intentFilters),
    },

    ios: {
      ...(baseConfig.ios ?? {}),
      bundleIdentifier: readString(process.env.EXPO_PUBLIC_IOS_BUNDLE_IDENTIFIER) ?? baseConfig.ios?.bundleIdentifier ?? 'com.wiez.wiez',
    },

    plugins: withSentryPluginConfig(baseConfig.plugins),

    extra,
  };
};

function withGoogleServicesFile(configured) {
  const fromEnv = readString(process.env.GOOGLE_SERVICES_JSON);
  if (fromEnv) return { googleServicesFile: fromEnv };
  if (configured) return { googleServicesFile: configured };
  const local = path.join(__dirname, 'google-services.json');
  return fs.existsSync(local) ? { googleServicesFile: './google-services.json' } : {};
}

function resolveAppLinkHosts() {
  const configured = readString(process.env.APP_LINK_HOSTS);
  if (configured) {
    return configured
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean);
  }
  const webAppUrl = readString(process.env.EXPO_PUBLIC_WEB_APP_URL);
  if (!webAppUrl) return [];
  try {
    const url = new URL(webAppUrl);
    return url.protocol === 'https:' ? [url.hostname.toLowerCase()] : [];
  } catch {
    return [];
  }
}

function withAppLinkIntentFilters(intentFilters) {
  const hosts = resolveAppLinkHosts();
  if (hosts.length === 0) return intentFilters;
  return [
    ...(Array.isArray(intentFilters) ? intentFilters : []),
    {
      action: 'VIEW',
      autoVerify: true,
      data: hosts.flatMap((host) =>
        [
          ...appLinkPaths.pathPrefixes.map((pathPrefix) => ({ scheme: 'https', host, pathPrefix })),
          ...appLinkPaths.paths.map((path) => ({ scheme: 'https', host, path })),
          ...appLinkPaths.pathPatterns.map((pathPattern) => ({ scheme: 'https', host, pathPattern })),
        ],
      ),
      category: ['BROWSABLE', 'DEFAULT'],
    },
  ];
}

function withSentryPluginConfig(plugins) {
  const organization = readString(process.env.SENTRY_ORG);
  const project = readString(process.env.SENTRY_PROJECT);
  if (!Array.isArray(plugins) || !organization || !project) {
    return plugins;
  }

  const url = readString(process.env.SENTRY_URL);
  return plugins.map((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    if (name !== '@sentry/react-native') return plugin;
    return [
      '@sentry/react-native',
      {
        ...(Array.isArray(plugin) ? (plugin[1] ?? {}) : {}),
        organization,
        project,
        ...(url ? { url } : {}),
      },
    ];
  });
}
