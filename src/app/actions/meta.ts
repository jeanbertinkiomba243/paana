"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwnedStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { metaAppConfig } from "@/lib/env";
import { listAdAccounts, listPixels } from "@/lib/meta/graph";
import { newEventId } from "@/lib/meta/events";
import { decryptStoreToken, sendStoreEvent } from "@/lib/meta/service";
import { env } from "@/lib/env";

const metaPath = (storeId: string) => `/dashboard/stores/${storeId}/meta`;

async function loadConnection(storeId: string) {
  const { store } = await requireOwnedStore(storeId);
  const conn = await db.metaConnection.findUnique({ where: { storeId } });
  const cfg = metaAppConfig();
  if (!conn || !cfg) redirect(metaPath(storeId));
  return { store, conn, cfg, token: decryptStoreToken(conn.accessTokenEnc) };
}

/**
 * Enregistre le compte pub et le pixel choisis. On revérifie côté serveur que
 * le token du marchand a bien accès aux deux (impossible de choisir le pixel d'un autre).
 */
export async function saveMetaSelection(storeId: string, form: FormData) {
  const { conn, cfg, token } = await loadConnection(storeId);
  const opts = { version: cfg.graphVersion, appSecret: cfg.appSecret };
  const adAccountId = String(form.get("adAccountId") ?? "");
  const pixelId = String(form.get("pixelId") ?? "");

  const accounts = await listAdAccounts(token, opts);
  const account = accounts.find((a) => a.id === adAccountId);
  if (!account) redirect(`${metaPath(storeId)}?error=bad_selection`);

  let pixel: { id: string; name: string } | undefined;
  if (pixelId) {
    pixel = (await listPixels(account.id, token, opts)).find((p) => p.id === pixelId);
    if (!pixel) redirect(`${metaPath(storeId)}?error=bad_selection`);
  }

  await db.metaConnection.update({
    where: { id: conn.id },
    data: {
      adAccountId: account.id,
      adAccountName: account.name,
      pixelId: pixel?.id ?? null,
      pixelName: pixel?.name ?? null,
    },
  });
  revalidatePath(metaPath(storeId));
  redirect(`${metaPath(storeId)}?saved=1`);
}

export async function saveMetaSettings(storeId: string, form: FormData) {
  await requireOwnedStore(storeId);
  const code = String(form.get("testEventCode") ?? "").trim().slice(0, 40);
  await db.metaConnection.update({
    where: { storeId },
    data: { testEventCode: code || null, capiEnabled: form.get("capiEnabled") === "on" },
  });
  revalidatePath(metaPath(storeId));
}

export async function sendMetaTestEvent(storeId: string) {
  const { store } = await requireOwnedStore(storeId);
  await sendStoreEvent(store.id, {
    eventName: "PageView",
    eventId: newEventId("test"),
    eventSourceUrl: `${env.appUrl}/s/${store.slug}`,
    user: { userAgent: "PAANA test", clientIp: "127.0.0.1", externalId: `paana-test-${store.id}` },
  });
  revalidatePath(metaPath(storeId));
}

export async function disconnectMeta(storeId: string) {
  await requireOwnedStore(storeId);
  await db.metaConnection.deleteMany({ where: { storeId } });
  revalidatePath(metaPath(storeId));
}
