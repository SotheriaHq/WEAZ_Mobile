import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { AppBackButton } from '@/components/ui/AppBackButton';
import { BuyerPaymentHistoryPanel } from '@/components/orders/BuyerPaymentHistoryPanel';
import { useAuth } from '@/src/auth/AuthContext';
import { getApiSessionScope } from '@/src/api/httpClient';

export default function PaymentHistoryScreen() {
  const { status, user } = useAuth();
  return <SafeAreaView style={{ flex: 1 }}>
    <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><AppBackButton fallbackHref="/orders" /></View>
    {status === 'authenticated' && user?.id ? <BuyerPaymentHistoryPanel key={user.id+':'+getApiSessionScope()} /> : <View style={{ padding: 16, gap: 12 }}>
      <AppText>{status === 'loading' ? 'Checking sign-in…' : 'Sign in to see your payment history'}</AppText>
      {status !== 'loading' && <Button title="Sign in" onPress={() => router.push({ pathname:'/(auth)/login', params:{ next:'/payment-history' } } as never)} />}
    </View>}
  </SafeAreaView>;
}
