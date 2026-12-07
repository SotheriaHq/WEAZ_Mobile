const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

const NODE_MODULE_SHIMS = {
  punycode: require.resolve('punycode/'),
};

const defaultResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const shim = NODE_MODULE_SHIMS[moduleName];
  if (shim) {
    return { type: 'sourceFile', filePath: shim };
  }
  return (defaultResolveRequest ?? context.resolveRequest)(
    context,
    moduleName,
    platform,
  );
};

const baseGetTransformOptions = config.transformer.getTransformOptions;

config.transformer.getTransformOptions = async (
  entryPoints,
  options,
  getDependenciesOf,
) => {
  const base = await baseGetTransformOptions(
    entryPoints,
    options,
    getDependenciesOf,
  );

  return {
    ...base,
    transform: {
      ...base.transform,
      inlineRequires: true,
      nonInlinedRequires: [
        'React',
        'react',
        'react-compiler-runtime',
        'react/jsx-dev-runtime',
        'react/jsx-runtime',
        'react-native',
        'react-native-reanimated',
        'react-native-gesture-handler',
        'react-native-safe-area-context',
        'expo-router/entry',
        'expo',
      ],
    },
  };
};

module.exports = config;
