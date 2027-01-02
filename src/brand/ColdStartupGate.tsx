import React, { type ReactNode, useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StartupWordmark } from './StartupWordmark';

// Module lifetime is process lifetime on release Android. Ordinary routes and
// foreground callbacks never change this latch or recreate a cold introduction.
let coldStartupFinished = false;

export function ColdStartupGate({ children, shellReady, hideNative, recoverNativeHide }: {
  children: ReactNode;
  shellReady: boolean;
  hideNative: () => Promise<void>;
  recoverNativeHide: () => void;
}) {
  const [drawingComplete, setDrawingComplete] = useState(coldStartupFinished);
  const [traceComplete, setTraceComplete] = useState(coldStartupFinished);
  const completeDrawing=useCallback(()=>setDrawingComplete(true),[]);
  const completeTrace = useCallback(() => setTraceComplete(true), []);
  const showIntro = !coldStartupFinished && !(shellReady && traceComplete);
  useEffect(() => {
    if (shellReady && traceComplete) coldStartupFinished = true;
  }, [shellReady, traceComplete]);
  return (
    <View style={styles.root}>
      <View style={styles.root} pointerEvents={showIntro ? 'none' : 'auto'}
        accessibilityElementsHidden={showIntro} importantForAccessibility={showIntro ? 'no-hide-descendants' : 'auto'}>
        {/* Font/cache preparation remains in RootLayout, but do not mount the
            heavy Auth/Router/Runway tree during the actual first drawing.
            It starts behind the completed mark during the attribution dwell. */}
        {drawingComplete ? children : null}
      </View>
      {showIntro ? <View style={styles.overlay} accessibilityViewIsModal testID="cold-startup-overlay">
        <StartupWordmark hideNative={hideNative} recoverNativeHide={recoverNativeHide}
          onDrawingComplete={completeDrawing} onTraceComplete={completeTrace} loading={!shellReady} />
      </View> : null}
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#FFFFFF', zIndex: 1000 },
});
