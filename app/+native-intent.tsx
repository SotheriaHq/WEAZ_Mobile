import { resolveMobileAuthRoute } from '@/src/utils/authLinkRouting';
import { claimFreshLaunchUrl } from '@/src/navigation/launchLinkLedger';
import { rememberPendingEmailVerification } from '@/src/auth/pendingEmailVerification';
import { isSafeMobileNavigationPath } from '@/src/utils/navigationInput';
import { nativePathForWebLink } from '@/src/navigation/webLinkRouting';

export async function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (!isSafeMobileNavigationPath(path)) return initial ? '/' : '';
  try {
    const authRoute = resolveMobileAuthRoute(path);
    if (authRoute) {
      if (authRoute.pathname === '/(auth)/verify-email' && authRoute.params?.token) {
        await rememberPendingEmailVerification(authRoute.params.token);
      }
      return initial ? '/' : '';
    }
    if (initial) {
      const fresh = await claimFreshLaunchUrl(path);
      return fresh ? (nativePathForWebLink(fresh) ?? fresh) : '/';
    }
    return nativePathForWebLink(path) ?? path;
  } catch {
    return path;
  }
}
