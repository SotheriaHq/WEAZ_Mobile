import { Redirect } from 'expo-router';

/**
 * The size guide moved to `/charts`.
 *
 * It was a static table reachable only from Settings → Size Guide. It now
 * lives on the island as the measurement guide (`app/(tabs)/charts.tsx`).
 * Conversion charts and personal fitting comparison are a contextual reference. This route stays so
 * any link or notification that still points at `/size-guide` lands on it
 * rather than a missing screen.
 */
export default function SizeGuideRedirect() {
  // Cast until the dev server regenerates typed routes for `(tabs)/charts`.
  return <Redirect href={'/charts' as never} />;
}
