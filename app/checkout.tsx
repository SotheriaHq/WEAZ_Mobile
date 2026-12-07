import { Redirect } from 'expo-router';

import { useAuth } from '@/src/auth/AuthContext';
import { isBrandAccount } from '@/src/auth/brandAccess';
import MobileCheckoutScreen from '@/src/features/checkout/MobileCheckoutScreen';

export default function CheckoutScreen() {
  const { status, user } = useAuth();
  if (status === 'unauthenticated' || isBrandAccount(user)) {
    return <Redirect href="/" />;
  }
  return <MobileCheckoutScreen />;
}
