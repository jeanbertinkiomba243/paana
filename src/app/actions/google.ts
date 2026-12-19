"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwnedStore } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { env, googleAppConfig } from "@/lib/env";
import { listAdsCustomers, listWebConversionActions } from "@/lib/google/ads";
import { ensureMeasurementProtocolSecret, listGa4Properties, listWebStreams } from "@/lib/google/analytics";
import { revokeToken } from "@/lib/google/oauth";
import { adsContext, decryptGoogleSecret, googleAccessToken, sendGa4ServerEvent } from "@/lib/google/service";

const googlePath = (storeId: string) => `/dashboard/stores/${storeId}/google`;

async function loadConnection(storeId: string) {
  const { store } = await requireOwnedStore(storeId);
  const conn = await db.googleConnection.findUnique({ where: { storeId } });
  const cfg = googleAppConfig();
  if (!conn || !cfg) redirect(googlePath(storeId));
  return { store, conn, cfg, token: await googleAccessToken(conn, cfg) };
}

/**
 * Enregistre la propriété GA4 + le flux Web choisis. On revérifie côté serveur que le compte
 * Google DU MARCHAND y a accès (impossible de choisir le tag d'un autre), puis on crée
 * le secret Measurement Protocol pour l'envoi côté serveur.
 */
export async function saveGa4Selection(storeId: string, form: FormData) {
  const { conn, token } = await loadConnection(storeId);
  const propertyId = String(form.get("propertyId") ?? "");
  const streamName = String(form.get("streamName") ?? "");

  if (!propertyId) {
    await db.googleConnection.update({
      where: { id: conn.id },
      data: { ga4PropertyId: null, ga4PropertyName: null, ga4StreamId: null, ga4MeasurementId: null, ga4ApiSecretEnc: null },
    });
    revalidatePath(googlePath(storeId));
    redirect(`${googlePath(storeId)}?saved=ga4`);
  }

  const property = (await listGa4Properties(token)).find((p) => p.property === propertyId);
  if (!property) redirect(`${googlePath(storeId)}?error=bad_selection`);
  const stream = (await listWebStreams(property.property, token)).find((s) => s.name === streamName);
  if (!stream) redirect(`${googlePath(storeId)}?error=bad_selection`);

  let secretEnc: string | null = null;
  let warning: string | null = null;
  try {
    const secret = await ensureMeasurementProtocolSecret(property.property, stream.name, token);
    secretEnc = encryptSecret(secret, env.tokenEncryptionKey);
  } catch (err) {
    // Rôle « Lecteur » seulement, par exemple : le tag navigateur marche quand même.
    warning = `Envoi côté serveur indisponible : ${err instanceof Error ? err.message : String(err)}`;
  }

  await db.googleConnection.update({
    where: { id: conn.id },
    data: {
      ga4PropertyId: property.property,
      ga4PropertyName: `${property.displayName} (${property.accountName})`,
      ga4StreamId: stream.name,
      ga4MeasurementId: stream.measurementId,
      ga4ApiSecretEnc: secretEnc,
      lastError: warning,
    },
  });
  revalidatePath(googlePath(storeId));
  redirect(`${googlePath(storeId)}?saved=ga4`);
}

/** Enregistre le compte Google Ads et l'action de conversion « Achat » choisis (revérifiés). */
export async function saveAdsSelection(storeId: string, form: FormData) {
  const { conn, cfg, token } = await loadConnection(storeId);
  const ctx = adsContext(cfg, token);
  if (!ctx) redirect(`${googlePath(storeId)}?error=ads_not_configured`);
  const customerId = String(form.get("customerId") ?? "");
  const actionName = String(form.get("conversionAction") ?? "");

  if (!customerId) {
    await db.googleConnection.update({
      where: { id: conn.id },
      data: {
        adsCustomerId: null,
        adsCustomerName: null,
        adsLoginCustomerId: null,
        adsConversionAction: null,
        adsConversionName: null,
        adsSendTo: null,
      },
    });
    revalidatePath(googlePath(storeId));
    redirect(`${googlePath(storeId)}?saved=ads`);
  }

  const customer = (await listAdsCustomers(ctx)).find((c) => c.id === customerId);
  if (!customer) redirect(`${googlePath(storeId)}?error=bad_selection`);
  const actions = await listWebConversionActions(customer.id, { ...ctx, loginCustomerId: customer.loginCustomerId });
  const action = actionName ? actions.find((a) => a.resourceName === actionName) : undefined;
  if (actionName && !action) redirect(`${googlePath(storeId)}?error=bad_selection`);

  await db.googleConnection.update({
    where: { id: conn.id },
    data: {
      adsCustomerId: customer.id,
      adsCustomerName: customer.name,
      adsLoginCustomerId: customer.loginCustomerId,
      adsConversionAction: action?.resourceName ?? null,
      adsConversionName: action?.name ?? null,
      adsSendTo: action?.sendTo ?? null,
    },
  });
  revalidatePath(googlePath(storeId));
  redirect(`${googlePath(storeId)}?saved=ads`);
}

export async function saveGoogleSettings(storeId: string, form: FormData) {
  await requireOwnedStore(storeId);
  await db.googleConnection.update({
    where: { storeId },
    data: {
      ga4ServerEnabled: form.get("ga4ServerEnabled") === "on",
      adsEnhancedEnabled: form.get("adsEnhancedEnabled") === "on",
    },
  });
  revalidatePath(googlePath(storeId));
}

/** Valide un événement purchase fictif auprès du serveur de validation GA4 (rien n'est enregistré). */
export async function sendGoogleTestEvent(storeId: string) {
  const { store } = await requireOwnedStore(storeId);
  await sendGa4ServerEvent(
    store.id,
    {
      name: "purchase",
      params: {
        currency: store.currency,
        value: 1,
        transaction_id: `paana-test-${Date.now()}`,
        items: [{ item_id: "paana-test", item_name: "Test PAANA", price: 1, quantity: 1 }],
      },
      ref: "test",
    },
    { debug: true },
  );
  revalidatePath(googlePath(storeId));
}

export async function disconnectGoogle(storeId: string) {
  await requireOwnedStore(storeId);
  const conn = await db.googleConnection.findUnique({ where: { storeId } });
  if (conn) {
    await db.googleConnection.delete({ where: { id: conn.id } });
    // Révoquer chez Google coupe l'autorisation pour TOUTES les boutiques connectées avec ce compte
    // Google : on ne le fait que s'il n'est plus utilisé ailleurs.
    const stillUsed = await db.googleConnection.count({ where: { googleUserId: conn.googleUserId } });
    if (!stillUsed) {
      try {
        await revokeToken(decryptGoogleSecret(conn.refreshTokenEnc));
      } catch {}
    }
  }
  revalidatePath(googlePath(storeId));
}
