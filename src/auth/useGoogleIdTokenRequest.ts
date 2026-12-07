import { useCallback, useMemo } from "react";
import { Platform } from "react-native";
import * as Application from "expo-application";
import * as WebBrowser from "expo-web-browser";
import { exchangeCodeAsync } from "expo-auth-session";
import * as Google from "expo-auth-session/providers/google";

import {
  googleSignInAlreadyRunning,
  googleSignInCancelled,
  googleSignInNoCode,
  googleSignInNoToken,
  googleSignInNotConfigured,
  googleSignInNotReady,
  googleSignInUnavailable,
} from "@/src/auth/authErrors";
import {
  beginGoogleAuthRedirectRecovery,
  clearGoogleAuthRedirectRecovery,
  endGoogleAuthSessionKeepingRecovery,
  salvageLiveGoogleAuthRedirect,
  type GoogleAuthContinuation,
} from "@/src/auth/googleRedirectRecovery";
import { env } from "@/src/config/env";

WebBrowser.maybeCompleteAuthSession();

const UNCONFIGURED_GOOGLE_CLIENT_ID =
  "wiez-google-auth-not-configured.apps.googleusercontent.com";

const nativeGoogleRedirectUri = Application.applicationId
  ? `${Application.applicationId}:/oauthredirect`
  : undefined;

const usableClientId = (
  value: string | undefined | null,
): string | undefined => {
  const normalized = String(value ?? "").trim();
  if (!normalized || normalized.startsWith("<")) return undefined;
  return normalized;
};

type GoogleClientIds = {
  webClientId?: string;
  iosClientId?: string;
  androidClientId?: string;
};

const getGoogleClientIds = (): GoogleClientIds => ({
  webClientId: usableClientId(env.google.webClientId),
  iosClientId: usableClientId(env.google.iosClientId),
  androidClientId: usableClientId(env.google.androidClientId),
});

const platformClientId = (clientIds: GoogleClientIds): string | undefined => {
  if (Platform.OS === "ios") {
    return clientIds.iosClientId;
  }
  if (Platform.OS === "android") {
    return clientIds.androidClientId;
  }
  return clientIds.webClientId;
};

type UseGoogleIdTokenRequestOptions = {
  loginHint?: string;
};

export function useGoogleIdTokenRequest(
  options: UseGoogleIdTokenRequestOptions = {},
) {
  const config = useMemo(() => {
    const clientIds = getGoogleClientIds();
    const fallbackClientId =
      platformClientId(clientIds) ?? UNCONFIGURED_GOOGLE_CLIENT_ID;

    return {
      webClientId:
        Platform.OS === "web" ? fallbackClientId : clientIds.webClientId,
      iosClientId:
        Platform.OS === "ios" ? fallbackClientId : clientIds.iosClientId,
      androidClientId:
        Platform.OS === "android"
          ? fallbackClientId
          : clientIds.androidClientId,
      selectAccount: true,
      scopes: ["openid", "email", "profile"],
      ...(options.loginHint?.trim()
        ? { loginHint: options.loginHint.trim() }
        : {}),
      ...(Platform.OS !== "web" && nativeGoogleRedirectUri
        ? { redirectUri: nativeGoogleRedirectUri }
        : {}),
    };
  }, [options.loginHint]);

  const [request, , promptAsync] = Google.useIdTokenAuthRequest(config);
  const configured = Boolean(platformClientId(getGoogleClientIds()));

  const requestGoogleIdToken = useCallback(
    async (continuation?: GoogleAuthContinuation) => {
      if (!configured) {
        if (__DEV__) {
          console.warn(
            "[google-auth] not configured — set EXPO_PUBLIC_GOOGLE_*_CLIENT_ID and restart Metro (EXPO_PUBLIC_* is inlined at bundle time).",
          );
        }
        throw googleSignInNotConfigured();
      }
      if (!request) throw googleSignInNotReady();

      const codeVerifier = request.codeVerifier?.trim();
      if (!codeVerifier) throw googleSignInNotReady();

      await beginGoogleAuthRedirectRecovery({
        clientId: request.clientId,
        redirectUri: request.redirectUri,
        codeVerifier,
        state: request.state,
        continuation,
      });

      let keepRecoveryRecord = false;

      try {
        const result = await promptAsync(
          Platform.OS === "android" ? { createTask: false } : undefined,
        );

        if (__DEV__) {
          console.log(
            `[google-auth] promptAsync → "${result.type}" (redirectUri ${request.redirectUri})`,
          );
        }

        if (result.type === "cancel" || result.type === "dismiss") {
          const salvaged = await salvageLiveGoogleAuthRedirect();
          if (__DEV__) {
            console.log(
              `[google-auth] browser reported "${result.type}"; redirect ${
                salvaged ? "salvaged — completing sign-in" : "not captured — treating as a real cancel"
              }`,
            );
          }
          if (salvaged) return salvaged.idToken;

          keepRecoveryRecord = true;
          throw googleSignInCancelled();
        }
        if (result.type === "locked") {
          throw googleSignInAlreadyRunning();
        }
        if (result.type !== "success") {
          throw googleSignInUnavailable();
        }

        const directIdToken = result.params?.id_token?.trim();
        if (directIdToken) return directIdToken;

        const code = result.params?.code?.trim();
        if (!code) throw googleSignInNoCode();

        const tokenResponse = await exchangeCodeAsync(
          {
            clientId: request.clientId,
            redirectUri: request.redirectUri,
            code,
            extraParams: { code_verifier: codeVerifier },
          },
          Google.discovery,
        );

        const idToken = tokenResponse.idToken?.trim();
        if (!idToken) throw googleSignInNoToken();

        return idToken;
      } finally {
        if (keepRecoveryRecord) {
          endGoogleAuthSessionKeepingRecovery();
        } else {
          await clearGoogleAuthRedirectRecovery();
        }
      }
    },
    [configured, promptAsync, request],
  );

  return {
    configured,
    ready: configured && Boolean(request),
    requestGoogleIdToken,
  };
}
