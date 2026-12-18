import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { encryptSecret, verifyPayload } from "@/lib/crypto";
import { db } from "@/lib/db";
import { env, metaAppConfig } from "@/lib/env";
import { getGrantedScopes, getMe } from "@/lib/meta/graph";
import { exchangeCode } from "@/lib/meta/oauth";

// Étape 2 : Meta renvoie le marchand ici avec ?code=…&state=…
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const state = verifyPayload<{ storeId: string; userId: string; nonce: string }>(
    params.get("state") ?? "",
    env.sessionSecret,
  );
  const fail = (code: string, storeId?: string) => {
    const url = new URL(storeId ? `/dashboard/stores/${storeId}/meta` : "/dashboard", req.url);
    url.searchParams.set("error", code);
    const res = NextResponse.redirect(url);
    res.cookies.delete({ name: "paana_meta_nonce", path: "/api/meta" });
    return res;
  };

  if (!state) return fail("invalid_state");
  if (req.cookies.get("paana_meta_nonce")?.value !== state.nonce) return fail("invalid_state", state.storeId);

  const user = await currentUser();
  if (!user || user.id !== state.userId) return fail("invalid_state", state.storeId);
  const store = await db.store.findFirst({ where: { id: state.storeId, ownerId: user.id } });
  if (!store) return fail("invalid_state");

  if (params.get("error")) return fail("denied", store.id); // le marchand a annulé
  const code = params.get("code");
  const cfg = metaAppConfig();
  if (!code || !cfg) return fail("app_not_configured", store.id);

  try {
    const token = await exchangeCode(code, cfg);
    const opts = { version: cfg.graphVersion, appSecret: cfg.appSecret };
    const [me, scopes] = await Promise.all([getMe(token.accessToken, opts), getGrantedScopes(token.accessToken, opts)]);
    const data = {
      fbUserId: me.id,
      fbUserName: me.name,
      accessTokenEnc: encryptSecret(token.accessToken, env.tokenEncryptionKey),
      tokenExpiresAt: token.expiresAt,
      grantedScopes: scopes.join(","),
      lastError: null,
    };
    const existing = await db.metaConnection.findUnique({ where: { storeId: store.id } });
    // Nouveau compte Facebook : on oublie l'ancien compte pub / pixel choisi.
    const reset =
      existing && existing.fbUserId !== me.id
        ? { adAccountId: null, adAccountName: null, pixelId: null, pixelName: null }
        : {};
    await db.metaConnection.upsert({
      where: { storeId: store.id },
      create: { storeId: store.id, ...data, connectedAt: new Date() },
      update: { ...data, ...reset, connectedAt: new Date() },
    });
  } catch (err) {
    console.error("[meta] échec du callback OAuth", err);
    return fail("token_exchange", store.id);
  }

  const res = NextResponse.redirect(new URL(`/dashboard/stores/${store.id}/meta?connected=1`, req.url));
  res.cookies.delete({ name: "paana_meta_nonce", path: "/api/meta" });
  return res;
}
