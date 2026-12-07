import { Redirect } from 'expo-router';

export default function SizeGuideRedirect() {
  return <Redirect href={'/charts' as never} />;
}
