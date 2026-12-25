import React from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle, type ImageStyle } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { StableImage } from '@/components/ui/StableImage';

type Media={uri:string|null;cacheKey:string|null;renderKey:string};
export function PublicOwnerMediaImage({media,containerStyle,imageStyle}:{media:Media;containerStyle?:StyleProp<ViewStyle>;imageStyle?:StyleProp<ImageStyle>}) {
  if(!media.uri)return null;
  // Never send a proven public cache key through StableImage's owner-signed
  // resolver. It may renew a now-private URL. Public proof owns this source.
  if(!media.cacheKey)return <StableImage key={media.renderKey} uri={media.uri} containerStyle={containerStyle} imageStyle={imageStyle} resizeMode="cover" cachePolicy="memory"/>;
  return <View style={containerStyle}><ExpoImage key={media.renderKey} source={{uri:media.uri,cacheKey:media.cacheKey}} contentFit="cover" cachePolicy="memory-disk" recyclingKey={media.renderKey} style={[StyleSheet.absoluteFill,imageStyle]} transition={180}/></View>;
}
