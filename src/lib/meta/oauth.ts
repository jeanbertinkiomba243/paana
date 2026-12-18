import type { MetaAppConfig } from "../env";
import { graphUrl, type FetchLike, GraphError } from "./graph";

// Facebook Login for Business : chaque marchand autorise PAANA sur SES actifs
// (compte pub + pixel). Avec un META_LOGIN_CONFIG_ID, Meta affiche l'écran
// « Business » et les permissions viennent de la configuration ; sinon on
// retombe sur la liste de scopes ci-dessous.
export const META_SCOPES = ["ads_management", "ads_read", "business_management"];

export function buildAuthorizeUrl(cfg: MetaAppConfig, state: string): string {
  const url = new URL(`https://www.facebook.com/${cfg.graphVersion}/dialog/oauth`);
  url.searchParams.set("client_id", cfg.appId);
  url.searchParams.set("redirect_uri", cfg.redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("response_type", "code");
  if (cfg.loginConfigId) {
    url.searchParams.set("config_id", cfg.loginConfigId);
    url.searchParams.set("override_default_response_type", "true");
  } else {
    url.searchParams.set("scope", META_SCOPES.join(","));
  }
  return url.toString();
}

export interface TokenResult {
  accessToken: string;
  expiresAt: Date | null;
}

async function tokenRequest(params: Record<string, string>, cfg: MetaAppConfig, fetchImpl: FetchLike) {
  const url = new URL(graphUrl(cfg.graphVersion, "oauth/access_token"));
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetchImpl(url, { cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string; code?: number };
  };
  if (!res.ok || !json.access_token) {
    throw new GraphError(json.error?.message ?? "Échange du code OAuth refusé", res.status, json.error?.code);
  }
  return json;
}

/**
 * Code OAuth -> token. Si le token est un token utilisateur à courte durée,
 * on l'échange contre un token longue durée (~60 jours). Les tokens
 * « utilisateur système » (config Login for Business) n'expirent pas.
 */
export async function exchangeCode(code: string, cfg: MetaAppConfig, fetchImpl: FetchLike = fetch): Promise<TokenResult> {
  const short = await tokenRequest(
    { client_id: cfg.appId, client_secret: cfg.appSecret, redirect_uri: cfg.redirectUri, code },
    cfg,
    fetchImpl,
  );
  if (!short.expires_in) return { accessToken: short.access_token!, expiresAt: null };
  try {
    const long = await tokenRequest(
      {
        grant_type: "fb_exchange_token",
        client_id: cfg.appId,
        client_secret: cfg.appSecret,
        fb_exchange_token: short.access_token!,
      },
      cfg,
      fetchImpl,
    );
    return {
      accessToken: long.access_token!,
      expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null,
    };
  } catch {
    return { accessToken: short.access_token!, expiresAt: new Date(Date.now() + short.expires_in * 1000) };
  }
}
