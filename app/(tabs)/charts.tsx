import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, type Href } from 'expo-router';
import { MeasurementGuideWorkspace } from '@/components/sizing/MeasurementGuideWorkspace';
import { ProfileApi } from '@/src/api/ProfileApi';
import { useAuth } from '@/src/auth/AuthContext';
import type { LengthUnitPreference } from '@/src/data/sizeCharts';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { useTheme } from '@/src/theme/ThemeProvider';
import { drillDownPush } from '@/src/utils/mobileNavigation';

export default function ChartsScreen() {
  const { theme } = useTheme();
  const { status } = useAuth();
  const { standardScreenBottomPadding } = useScreenChrome();
  const [unit, setUnit] = useState<LengthUnitPreference>('CM');
  const unitChosenRef = useRef(false);
  useFocusEffect(useCallback(() => {
    if (status !== 'authenticated') return undefined;
    let active = true;
    void ProfileApi.getSizeFit().then(profile => {
      if (active && !unitChosenRef.current && (profile?.preferredLengthUnit === 'CM' || profile?.preferredLengthUnit === 'IN')) {
        setUnit(profile.preferredLengthUnit);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [status]));
  const openReference = () => drillDownPush({ pathname: '/size-chart-reference', params: { unit } } as Href);
  return (
    <SafeAreaView style={[styles.root,{backgroundColor:theme.colors.bg}]} edges={['top']}>
      <View style={[styles.guide,{paddingBottom:standardScreenBottomPadding}]}>
        <MeasurementGuideWorkspace unit={unit} onUnitChange={next=>{unitChosenRef.current=true;setUnit(next)}} onOpenReference={openReference}/>
      </View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root:{flex:1,minHeight:0},
  guide:{flex:1,minHeight:0},
});
