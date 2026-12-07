import React from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { AppText } from '@/components/ui/AppText';

export type PlatformKey = 'instagram' | 'facebook' | 'x' | 'twitter';

const OWN_MARKERS: Record<string, string> = {
  email: '✉️',
  phone: '📞',
  website: '🌐',
  qr: '🔳',
};

const PLATFORM_KEYS: Record<string, PlatformKey> = {
  instagram: 'instagram',
  facebook: 'facebook',
  x: 'x',
  twitter: 'twitter',
};

export function PlatformMark({
  platform,
  size = 16,
  color,
}: {
  platform: PlatformKey;
  size?: number;
  color: string;
}) {
  switch (platform) {
    case 'instagram':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x={2} y={2} width={20} height={20} rx={5.5} stroke={color} strokeWidth={1.9} />
          <Path
            d="M12 7.6a4.4 4.4 0 1 0 0 8.8 4.4 4.4 0 0 0 0-8.8Zm0 1.9a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z"
            fill={color}
          />
          <Path d="M17.4 5.4a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Z" fill={color} />
        </Svg>
      );
    case 'facebook':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.9h2.54V9.85c0-2.52 1.49-3.91 3.77-3.91 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.45 2.9h-2.33V22C18.34 21.24 22 17.08 22 12.06Z"
            fill={color}
          />
        </Svg>
      );
    case 'x':
    case 'twitter':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M17.53 3h3.02l-6.6 7.54L21.7 21h-6.07l-4.76-6.22L5.42 21H2.4l7.06-8.07L2.3 3h6.22l4.3 5.69L17.53 3Zm-1.06 16.17h1.67L7.6 4.73H5.81l10.66 14.44Z"
            fill={color}
          />
        </Svg>
      );
    default:
      return null;
  }
}

export function ContactMarker({
  label,
  color,
  size = 16,
}: {
  label: string;
  color: string;
  size?: number;
}) {
  const normalized = label.trim().toLowerCase();
  const platform = PLATFORM_KEYS[normalized];

  if (platform) {
    return (
      <View
        style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <PlatformMark platform={platform} size={size} color={color} />
      </View>
    );
  }

  return (
    <AppText
      variant="bodyReadable"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {OWN_MARKERS[normalized] ?? '🔗'}
    </AppText>
  );
}

export default PlatformMark;
