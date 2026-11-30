import { MarketV2Gate } from '@/src/features/market/v2/components/MarketV2HomeScreen';

// The server-composed Market is the only Market (owner, 30 Nov 2026: "Switch
// both on by default. I dont think we should allow any use the old endpoints").
export default function DiscoverScreen() {
  return <MarketV2Gate />;
}
