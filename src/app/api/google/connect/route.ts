import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { signPayload } from "@/lib/crypto";
import { db } from "@/lib/db";
import { env, googleAppConfig } from "@/lib/env";
import { buildAuthorizeUrl } from "@/lib/google/oauth";

const GOOGLE_FLOW_COOKIE = "paana_google_flow";

// Étape 1 : le marchand clique « Connecter Google » pour UNE boutique.
export async function GET(req: NextRequest) {
  const storeId = req.nextUrl.searchParams.get("storeId") ?? "";
  const user = await currentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));

  const store = await db.store.findFirst({ where: { id: storeId, ownerId: user.id } });
  if (!store) return NextResponse.redirect(new URL("/dashboard", req.url));

  const back = new URL(`/dashboard/stores/${store.id}/google`, req.url);
  const cfg = googleAppConfig();
  if (!cfg) {
    back.searchParams.set("error", "app_not_configured");
    return NextResponse.redirect(back);
  }

  const nonce = randomBytes(16).toString("base64url");
  const verifier = randomBytes(32).toString("base64url"); // PKCE
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = signPayload({ storeId: store.id, userId: user.id, nonce }, env.sessionSecret, 10 * 60_000);
  const res = NextResponse.redirect(buildAuthorizeUrl(cfg, state, challenge));
  // Lie le flux OAuth à ce navigateur (CSRF) et garde le vérificateur PKCE côté serveur.
  res.cookies.set(GOOGLE_FLOW_COOKIE, `${nonce}.${verifier}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/google",
    maxAge: 600,
  });
  return res;
}
