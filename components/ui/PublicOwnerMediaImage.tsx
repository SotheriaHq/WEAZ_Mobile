import React from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle, type ImageStyle } from 'react-native';
import { Image as ExpoImage, type ImageContentFit } from 'expo-image';

type Media={uri:string|null;cacheKey:string|null;renderKey:string};
/** The caller resolved the exact identity. Keep one native image through proof rotation. */
export function PublicOwnerMediaImage({media,containerStyle,imageStyle,contentFit='cover',onError,onLoad}:{media:Media;containerStyle?:StyleProp<ViewStyle>;imageStyle?:StyleProp<ImageStyle>;contentFit?:ImageContentFit;onError?:()=>void;onLoad?:()=>void}) {
  if(!media.uri)return null;
  return <View style={containerStyle}><ExpoImage key={media.renderKey}
    source={media.cacheKey?{uri:media.uri,cacheKey:media.cacheKey}:{uri:media.uri}}
    contentFit={contentFit} cachePolicy={media.cacheKey?'memory-disk':'memory'} recyclingKey={media.renderKey}
    style={[StyleSheet.absoluteFill,imageStyle]} transition={0} onError={onError} onLoad={onLoad}/></View>;
}
