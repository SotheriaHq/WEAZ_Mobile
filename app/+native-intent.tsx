import { recordExplicitVerificationLaunch } from '@/src/auth/explicitVerificationLaunch';
import { resolveMobileAuthRoute } from '@/src/utils/authLinkRouting';
import { claimFreshLaunchUrl } from '@/src/navigation/launchLinkLedger';
import { rememberPendingEmailVerification } from '@/src/auth/pendingEmailVerification';
import { isSafeMobileNavigationPath } from '@/src/utils/navigationInput';
import { nativePathForWebLink } from '@/src/navigation/webLinkRouting';

/**
 * Expo Router's hook for every system URL, before it becomes navigation.
 *
 * 1. Auth links (verify-email, reset-password) are NOT routed here. On Android
 *    Expo Router reads the launch URL through a race against a 150 ms timeout;
 *    a cold start on a real phone loses that race, the link is dropped, and the
 *    app opens on the Runway. So it sometimes routed these and sometimes not,
 *    and the app's own fallback navigated again on top. `AuthLinkGate` owns them
 *    now: it reads the URL without a timeout, spends the token once, and
 *    navigates when the navigator is actually mounted.
 *
 * 2. A launch URL Android is REPLAYING (the app was killed in the background and
 *    revived from Recents with the Intent that first started it) opens the root
 *    instead of re-running a link the person finished with. See
 *    `launchLinkLedger.ts`; `RouteRestorationGate` then returns them to where
 *    they actually were.
 *
 * 3. A verify-email link is WRITTEN DOWN here even though it is not routed here.
 *    This function is the one place Expo Router calls for every system URL it
 *    does see, cold or warm, and it runs before any provider exists — so it is
 *    the earliest moment the link can be made to survive the process. The gate
 *    still reads the launch URL itself, because Expo Router sometimes never
 *    gets it; between the two, the link is recorded whichever door it came
 *    through, and `pendingEmailVerification.ts` retries it until the server
 *    gives a final answer.
 */
export async function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (!isSafeMobileNavigationPath(path)) return initial ? '/' : '';
  try {
    const authRoute = resolveMobileAuthRoute(path);
    if (authRoute) {
      if (authRoute.pathname === '/(auth)/login' ||
        (authRoute.pathname === '/(auth)/verify-email' && authRoute.params?.explicitConfirm)) {
        if (initial) recordExplicitVerificationLaunch(path);
        return initial ? '/' : '';
      }
      if (authRoute.pathname === '/(auth)/verify-email' && authRoute.params?.token && !authRoute.params.explicitConfirm) {
        await rememberPendingEmailVerification(authRoute.params.token);
      }
      return initial ? '/' : '';
    }
    // 4. An emailed web link the app claims (App Links) opens the screen that
    //    shows the same thing; see `webLinkRouting.ts`. The replay ledger still
    //    records the URL Android delivered, which is what a replay repeats.
    if (initial) {
      const fresh = await claimFreshLaunchUrl(path);
      return fresh ? (nativePathForWebLink(fresh) ?? fresh) : '/';
    }
    return nativePathForWebLink(path) ?? path;
  } catch {
    return path;
  }
}
