import React, { useCallback } from 'react';
import { Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';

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
  const centerHandle = handleLabel && /^[\x20-\x7e]{1,58}$/.test(value) ? handleLabel : null;
  const minimumModules = centerHandle
    ? (value.length > 34 ? 29 : value.length > 17 ? 25 : 21)
    : (value.length > 63 ? 29 : value.length > 34 ? 25 : 21);
  const quietZone = Math.ceil(qrSize * 4 / minimumModules);
  const labelWidth = qrSize * 0.21;
  const labelHeight = qrSize * 0.09;
  const labelFontSize = Math.min(qrSize * 0.042, Math.max(1, labelWidth - 4) / ((centerHandle?.length || 1) * 0.75));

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
            accessibilityLabel={handleLabel ? `QR code for ${handleLabel}` : 'Profile QR code'}
            style={styles.qrFrame}
          >
            <QRCode
              value={value}
              size={qrSize}
              color={WIEZ_QR_FG}
              backgroundColor={WIEZ_QR_BG}
              quietZone={quietZone}
              ecl={centerHandle ? 'H' : 'M'}
            />
            {centerHandle ? (
              <View pointerEvents="none" style={styles.centerLabel}>
                <Svg width={labelWidth} height={labelHeight}>
                  <Rect width={labelWidth} height={labelHeight} rx={labelHeight / 2} fill={WIEZ_QR_BG} />
                  <SvgText
                    x={labelWidth / 2}
                    y={labelHeight / 2}
                    alignmentBaseline="central"
                    textAnchor="middle"
                    fill={WIEZ_QR_FG}
                    fontSize={labelFontSize}
                    fontWeight="bold"
                  >
                    {centerHandle}
                  </SvgText>
                </Svg>
              </View>
            ) : null}
          </View>

          <AppText variant="captionBold" tone="secondary" numberOfLines={1} style={styles.url}>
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
  centerLabel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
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
