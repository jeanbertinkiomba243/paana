import "server-only";
import type { GoogleConnection } from "@/generated/prisma/client";
import { decryptSecret } from "../crypto";
import { db } from "../db";
import { env, googleAppConfig, type GoogleAppConfig } from "../env";
import { uploadEnhancements, type AdsContext } from "./ads";
import { sendMeasurementProtocol, type Ga4EventParams, type MpPayload } from "./analytics";
import { randomClientId } from "./cookies";
import { hashedEmail, hashedPhone } from "./hashing";
import { GoogleApiError } from "./http";
import { refreshAccessToken } from "./oauth";

export const decryptGoogleSecret = (enc: string) => decryptSecret(enc, env.tokenEncryptionKey);

const EXPIRED = "Connexion Google expirée ou révoquée";

// Cache mémoire des access tokens (valables 1 h) par connexion.
const tokenCache = new Map<string, { key: string; token: string; expiresAt: number }>();

/** Access token Google frais pour la connexion DE LA BOUTIQUE (jamais envoyé au navigateur). */
export async function googleAccessToken(conn: GoogleConnection, cfg: GoogleAppConfig): Promise<string> {
  const cached = tokenCache.get(conn.id);
  if (cached && cached.key === conn.refreshTokenEnc && cached.expiresAt > Date.now() + 60_000) return cached.token;
  try {
    const t = await refreshAccessToken(decryptGoogleSecret(conn.refreshTokenEnc), cfg);
    tokenCache.set(conn.id, { key: conn.refreshTokenEnc, token: t.accessToken, expiresAt: t.expiresAt });
    if (conn.lastError?.startsWith(EXPIRED)) {
      await db.googleConnection.update({ where: { id: conn.id }, data: { lastError: null } });
    }
    return t.accessToken;
  } catch (err) {
    if (err instanceof GoogleApiError && err.isAuthError) {
      await db.googleConnection.update({
        where: { id: conn.id },
        data: { lastError: `${EXPIRED} : ${err.message}` },
      });
    }
    throw err;
  }
}

export function adsContext(cfg: GoogleAppConfig, accessToken: string, loginCustomerId?: string | null): AdsContext | null {
  if (!cfg.adsEnabled) return null;
  return {
    accessToken,
    developerToken: cfg.adsDeveloperToken,
    version: cfg.adsApiVersion,
    loginCustomerId: loginCustomerId ?? undefined,
  };
}

async function log(storeId: string, channel: "ga4" | "ads", eventName: string, ref: string, ok: boolean, detail: string) {
  await db.googleEventLog.create({ data: { storeId, channel, eventName, ref, ok, detail: detail.slice(0, 500) } });
}

export interface Ga4ServerEvent {
  name: string;
  params: Ga4EventParams;
  clientId?: string;
  sessionId?: string;
  email?: string;
  phone?: string;
  ref: string;
}

/**
 * Envoie un événement GA4 côté serveur (Measurement Protocol) au flux DE LA BOUTIQUE.
 * Ne lève jamais d'exception : un échec Google ne doit pas casser une commande.
 */
export async function sendGa4ServerEvent(storeId: string, e: Ga4ServerEvent, opts: { debug?: boolean } = {}) {
  const conn = await db.googleConnection.findUnique({ where: { storeId } });
  if (!conn?.ga4MeasurementId || !conn.ga4ApiSecretEnc || !conn.ga4ServerEnabled) return false;
  const em = hashedEmail(e.email);
  const ph = hashedPhone(e.phone);
  const payload: MpPayload = {
    client_id: e.clientId ?? randomClientId(),
    timestamp_micros: Date.now() * 1000,
    ...(em || ph
      ? { user_data: { ...(em ? { sha256_email_address: [em] } : {}), ...(ph ? { sha256_phone_number: [ph] } : {}) } }
      : {}),
    events: [
      {
        name: e.name,
        params: {
          ...e.params,
          ...(e.sessionId ? { session_id: e.sessionId } : {}),
          engagement_time_msec: 1,
          ...(opts.debug ? { debug_mode: true } : {}),
        },
      },
    ],
  };
  let ok = false;
  let detail = "";
  try {
    const res = await sendMeasurementProtocol(conn.ga4MeasurementId, decryptGoogleSecret(conn.ga4ApiSecretEnc), payload, opts);
    ok = res.validationMessages.length === 0;
    detail = ok
      ? `${opts.debug ? "validé" : "envoyé"} à ${conn.ga4MeasurementId}`
      : res.validationMessages.map((m) => m.description).join(" ; ");
  } catch (err) {
    detail = err instanceof Error ? err.message : String(err);
  }
  await log(storeId, "ga4", e.name, e.ref, ok, detail);
  return ok;
}

/** À la création d'une commande : la conversion améliorée Google Ads sera envoyée plus tard (cron). */
export async function shouldQueueAdsEnhancement(storeId: string) {
  const cfg = googleAppConfig();
  if (!cfg?.adsEnabled) return false;
  const conn = await db.googleConnection.findUnique({ where: { storeId } });
  return Boolean(conn?.adsCustomerId && conn.adsConversionAction && conn.adsEnhancedEnabled);
}

// Le tag doit avoir enregistré la conversion avant qu'on la complète ; Google accepte jusqu'à 24 h.
const MIN_DELAY_MS = 5 * 60_000;
const MAX_AGE_MS = 24 * 3600_000;
const MAX_TRIES = 6;

/**
 * Envoie les conversions améliorées en attente, boutique par boutique, chacune
 * avec SON compte Google Ads et SON token. Appelé par /api/cron/google-ads.
 */
export async function processPendingAdsEnhancements(now = new Date()) {
  const cfg = googleAppConfig();
  const summary = { sent: 0, failed: 0, retry: 0, expired: 0 };
  if (!cfg?.adsEnabled) return summary;

  const expired = await db.order.updateMany({
    where: { googleAdsUpload: "PENDING", createdAt: { lt: new Date(now.getTime() - MAX_AGE_MS) } },
    data: { googleAdsUpload: "FAILED" },
  });
  summary.expired = expired.count;

  const orders = await db.order.findMany({
    where: { googleAdsUpload: "PENDING", createdAt: { lte: new Date(now.getTime() - MIN_DELAY_MS) } },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  const byStore = new Map<string, typeof orders>();
  for (const o of orders) byStore.set(o.storeId, [...(byStore.get(o.storeId) ?? []), o]);

  for (const [storeId, storeOrders] of byStore) {
    const conn = await db.googleConnection.findUnique({ where: { storeId } });
    const ids = storeOrders.map((o) => o.id);
    if (!conn?.adsCustomerId || !conn.adsConversionAction || !conn.adsEnhancedEnabled) {
      await db.order.updateMany({ where: { id: { in: ids } }, data: { googleAdsUpload: "NONE" } });
      continue;
    }
    let ok = false;
    let detail = "";
    try {
      const token = await googleAccessToken(conn, cfg);
      const ctx = adsContext(cfg, token, conn.adsLoginCustomerId)!;
      await uploadEnhancements(
        conn.adsCustomerId,
        storeOrders.map((o) => ({
          conversionAction: conn.adsConversionAction!,
          orderId: o.id,
          hashedEmail: hashedEmail(o.email),
          hashedPhone: hashedPhone(o.phone),
          gclid: o.googleGclid ?? undefined,
          conversionTime: o.createdAt,
        })),
        ctx,
      );
      ok = true;
      detail = `${storeOrders.length} commande(s) envoyée(s) au compte ${conn.adsCustomerId}`;
    } catch (err) {
      detail = err instanceof Error ? err.message : String(err);
    }

    if (ok) {
      await db.order.updateMany({ where: { id: { in: ids } }, data: { googleAdsUpload: "SENT" } });
      summary.sent += ids.length;
    } else {
      // On réessaie au prochain passage (la conversion du tag n'est peut-être pas encore arrivée).
      await db.order.updateMany({ where: { id: { in: ids } }, data: { googleAdsTries: { increment: 1 } } });
      const giveUp = await db.order.updateMany({
        where: { id: { in: ids }, googleAdsTries: { gte: MAX_TRIES } },
        data: { googleAdsUpload: "FAILED" },
      });
      summary.failed += giveUp.count;
      summary.retry += ids.length - giveUp.count;
    }
    await log(storeId, "ads", "enhanced_conversion", ids.join(",").slice(0, 190), ok, detail);
  }
  return summary;
}
