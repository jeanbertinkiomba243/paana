import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { encryptSecret, verifyPayload } from "@/lib/crypto";
import { db } from "@/lib/db";
import { env, googleAppConfig } from "@/lib/env";
import { exchangeCode, getUserInfo, SCOPE_ANALYTICS } from "@/lib/google/oauth";

const FLOW_COOKIE = "paana_google_flow";

// Étape 2 : Google renvoie le marchand ici avec ?code=…&state=…
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const state = verifyPayload<{ storeId: string; userId: string; nonce: string }>(
    params.get("state") ?? "",
    env.sessionSecret,
  );
  const fail = (code: string, storeId?: string) => {
    const url = new URL(storeId ? `/dashboard/stores/${storeId}/google` : "/dashboard", req.url);
    url.searchParams.set("error", code);
    const res = NextResponse.redirect(url);
    res.cookies.delete({ name: FLOW_COOKIE, path: "/api/google" });
    return res;
  };

  if (!state) return fail("invalid_state");
  const [nonce, verifier] = (req.cookies.get(FLOW_COOKIE)?.value ?? "").split(".");
  if (!nonce || !verifier || nonce !== state.nonce) return fail("invalid_state", state.storeId);

  const user = await currentUser();
  if (!user || user.id !== state.userId) return fail("invalid_state", state.storeId);
  const store = await db.store.findFirst({ where: { id: state.storeId, ownerId: user.id } });
  if (!store) return fail("invalid_state");

  if (params.get("error")) return fail("denied", store.id); // le marchand a annulé
  const code = params.get("code");
  const cfg = googleAppConfig();
  if (!code || !cfg) return fail("app_not_configured", store.id);

  try {
    const token = await exchangeCode(code, verifier, cfg);
    if (!token.scopes.includes(SCOPE_ANALYTICS) && !token.scopes.some((s) => s.endsWith("/adwords"))) {
      // Le marchand a décoché toutes les autorisations utiles (écran de consentement granulaire).
      return fail("missing_scopes", store.id);
    }
    const me = await getUserInfo(token.accessToken);
    const existing = await db.googleConnection.findUnique({ where: { storeId: store.id } });
    const data = {
      googleUserId: me.sub,
      googleEmail: me.email,
      refreshTokenEnc: encryptSecret(token.refreshToken, env.tokenEncryptionKey),
      grantedScopes: token.scopes.join(" "),
      lastError: null,
    };
    // Autre compte Google : on oublie la propriété GA4 et le compte Ads choisis avant.
    const reset =
      existing && existing.googleUserId !== me.sub
        ? {
            ga4PropertyId: null,
            ga4PropertyName: null,
            ga4StreamId: null,
            ga4MeasurementId: null,
            ga4ApiSecretEnc: null,
            adsCustomerId: null,
            adsCustomerName: null,
            adsLoginCustomerId: null,
            adsConversionAction: null,
            adsConversionName: null,
            adsSendTo: null,
          }
        : {};
    await db.googleConnection.upsert({
      where: { storeId: store.id },
      create: { storeId: store.id, ...data, connectedAt: new Date() },
      update: { ...data, ...reset, connectedAt: new Date() },
    });
  } catch (err) {
    console.error("[google] échec du callback OAuth", err);
    return fail("token_exchange", store.id);
  }

  const res = NextResponse.redirect(new URL(`/dashboard/stores/${store.id}/google?connected=1`, req.url));
  res.cookies.delete({ name: FLOW_COOKIE, path: "/api/google" });
  return res;
}
