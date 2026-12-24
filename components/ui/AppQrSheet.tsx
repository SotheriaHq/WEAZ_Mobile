import React, { useCallback, useMemo } from 'react';
import { Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Svg, { ClipPath, Defs, Path, Rect, Text as SvgText } from 'react-native-svg';
import { buildProfileQrArtwork, PROFILE_QR_QUIET_MODULES } from '@/src/utils/profileQrArtwork';

import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { tokens } from '@/src/styles/tokens';

type AppQrSheetProps = {
  visible: boolean;
  title: string;
  subtitle?: string;
  qrValue?: string | null;
  displayUrl?: string | null;
  username?: string | null;
  shareMessage?: string;
  onClose: () => void;
};

const WIEZ_QR_FG = tokens.colors.qrForeground;
const WIEZ_QR_BG = tokens.colors.qrBackground;

export function AppQrSheet({
  visible,
  title,
  subtitle,
  qrValue,
  displayUrl,
  username,
  shareMessage,
  onClose,
}: AppQrSheetProps) {
  const { theme } = useTheme();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const value = qrValue?.trim() || '';
  const readableUrl = displayUrl?.trim() || value;
  const handle = username?.trim().replace(/^@+/, '');
  const handleLabel = handle ? `@${handle}` : null;
  const qrSize = Math.min(270, Math.max(1, width - tokens.spacing.lg * 2));
  const artwork = useMemo(() => {
    if (!value) return null;
    try {
      return buildProfileQrArtwork(value, handleLabel, qrSize);
    } catch {
      return null;
    }
  }, [value, handleLabel, qrSize]);

  const handleCopy = useCallback(async () => {
    if (!readableUrl) {
      toast.error('QR link is not available yet.');
      return;
    }

    await Clipboard.setStringAsync(readableUrl);
    toast.success('Link copied.');
  }, [readableUrl, toast]);

  const handleShare = useCallback(async () => {
    if (!readableUrl) {
      toast.error('QR link is not available yet.');
      return;
    }

    await Share.share({
      message: shareMessage || readableUrl,
      url: readableUrl,
    });
  }, [readableUrl, shareMessage, toast]);

  return (
    <AppBottomSheet
      visible={visible}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      showCloseButton
      closeButtonStyle="icon"
    >
      {value ? (
        <View style={styles.content}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={artwork ? (handleLabel ? `QR code for ${handleLabel}` : 'Profile QR code') : 'QR code unavailable'}
            style={styles.qrFrame}
          >
            {artwork ? (
              <Svg
                width={qrSize}
                height={qrSize}
                viewBox={`-${PROFILE_QR_QUIET_MODULES} -${PROFILE_QR_QUIET_MODULES} ${artwork.modules + PROFILE_QR_QUIET_MODULES * 2} ${artwork.modules + PROFILE_QR_QUIET_MODULES * 2}`}
              >
                <Rect
                  x={-PROFILE_QR_QUIET_MODULES}
                  y={-PROFILE_QR_QUIET_MODULES}
                  width={artwork.modules + PROFILE_QR_QUIET_MODULES * 2}
                  height={artwork.modules + PROFILE_QR_QUIET_MODULES * 2}
                  fill={WIEZ_QR_BG}
                />
                <Path d={artwork.path} fill={WIEZ_QR_FG} />
                {artwork.center ? (
                  <>
                    <Defs>
                      <ClipPath id="profileQrLabelClip">
                        <Rect x={artwork.center.left + 0.25} y={artwork.center.top + 0.25} width={artwork.center.width - 0.5} height={artwork.center.height - 0.5} />
                      </ClipPath>
                    </Defs>
                    <SvgText
                      clipPath="url(#profileQrLabelClip)"
                      x={artwork.modules / 2}
                      y={artwork.modules / 2}
                      alignmentBaseline="central"
                      textAnchor="middle"
                      fill={WIEZ_QR_FG}
                      fontSize={artwork.center.fontSize}
                      fontWeight="bold"
                    >
                      {artwork.center.text}
                    </SvgText>
                  </>
                ) : null}
              </Svg>
            ) : <AppText variant="captionBold">QR code unavailable</AppText>}
          </View>

          {handleLabel && !artwork?.center ? (
            <AppText variant="captionBold" tone="primary" style={styles.url}>{handleLabel}</AppText>
          ) : null}
          <AppText variant="captionBold" tone="secondary" style={styles.url}>
            {readableUrl}
          </AppText>

          <View style={styles.actions}>
            <Button title="Copy link" variant="secondary" size="sm" onPress={handleCopy} style={styles.actionButton} />
            <Button title="Share link" variant="primary" size="sm" onPress={handleShare} style={styles.actionButton} />
          </View>
        </View>
      ) : (
        <View style={[styles.emptyState, { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border }]}>
          <AppText variant="subtitle">QR code unavailable</AppText>
          <AppText variant="body" tone="muted">
            This brand profile link has not loaded yet. Pull to refresh and try again.
          </AppText>
        </View>
      )}
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  qrFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  url: {
    alignSelf: 'stretch',
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  actionButton: {
    flex: 1,
  },
  emptyState: {
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    padding: tokens.spacing.lg,
    gap: tokens.spacing.sm,
  },
});

export default AppQrSheet;
