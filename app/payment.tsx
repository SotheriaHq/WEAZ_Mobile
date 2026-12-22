import { useLocalSearchParams } from 'expo-router';
import MobilePaymentScreen from '@/src/features/checkout/MobilePaymentScreen';
import MobilePaymentStatusRecovery from '@/src/features/checkout/MobilePaymentStatusRecovery';

export default function PaymentScreen() {
  const params = useLocalSearchParams<{ statusOnly?: string }>();
  return params.statusOnly === '1' ? <MobilePaymentStatusRecovery /> : <MobilePaymentScreen />;
}
