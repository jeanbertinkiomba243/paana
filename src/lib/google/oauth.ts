import type { GoogleAppConfig } from "../env";
import { googleRequest, GoogleApiError, type FetchLike } from "./http";

// OAuth 2.0 « application Web » : chaque marchand autorise PAANA sur SON compte Google.
// access_type=offline + prompt=consent => Google renvoie un refresh token (stocké chiffré).
export const SCOPE_ADS = "https://www.googleapis.com/auth/adwords";
export const SCOPE_ANALYTICS = "https://www.googleapis.com/auth/analytics.edit";
export const GOOGLE_SCOPES = ["openid", "email", "profile", SCOPE_ANALYTICS, SCOPE_ADS];

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export function buildAuthorizeUrl(cfg: GoogleAppConfig, state: string, codeChallenge: string): string {
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", cfg.redirectUri);
  url.searchParams.set("response_type", "code");
  // Tant que Google Ads n'est pas activé sur PAANA, inutile de demander cet accès.
  const scopes = cfg.adsEnabled ? GOOGLE_SCOPES : GOOGLE_SCOPES.filter((s) => s !== SCOPE_ADS);
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent select_account");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
}

export async function exchangeCode(code: string, codeVerifier: string, cfg: GoogleAppConfig, fetchImpl?: FetchLike) {
  const t = await googleRequest<TokenResponse>(TOKEN_URL, {
    form: {
      code,
      code_verifier: codeVerifier,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    },
    fetchImpl,
  });
  if (!t.refresh_token) {
    throw new GoogleApiError("Google n'a pas renvoyé de refresh token", 400, "no_refresh_token");
  }
  return {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + t.expires_in * 1000,
    scopes: (t.scope ?? "").split(" ").filter(Boolean),
  };
}

export async function refreshAccessToken(refreshToken: string, cfg: GoogleAppConfig, fetchImpl?: FetchLike) {
  const t = await googleRequest<TokenResponse>(TOKEN_URL, {
    form: {
      refresh_token: refreshToken,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      grant_type: "refresh_token",
    },
    fetchImpl,
  });
  return { accessToken: t.access_token, expiresAt: Date.now() + t.expires_in * 1000 };
}

export function getUserInfo(accessToken: string, fetchImpl?: FetchLike) {
  return googleRequest<{ sub: string; email: string; name?: string }>(USERINFO_URL, { accessToken, fetchImpl });
}

/** Révoque l'autorisation chez Google (déconnexion). Ne lève pas d'exception. */
export async function revokeToken(token: string, fetchImpl: FetchLike = fetch) {
  try {
    await fetchImpl(REVOKE_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString(),
    });
  } catch {}
}
