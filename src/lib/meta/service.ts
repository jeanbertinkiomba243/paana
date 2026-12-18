import "server-only";
import { db } from "../db";
import { decryptSecret } from "../crypto";
import { env, metaAppConfig } from "../env";
import { sendCapiEvents, type CapiEventInput } from "./capi";
import { GraphError } from "./graph";

/** Token Meta déchiffré d'une boutique (jamais envoyé au navigateur). */
export function decryptStoreToken(accessTokenEnc: string) {
  return decryptSecret(accessTokenEnc, env.tokenEncryptionKey);
}

/**
 * Envoie un événement serveur avec le pixel et le token DE LA BOUTIQUE.
 * Ne lève jamais d'exception : un échec Meta ne doit pas casser une commande.
 */
export async function sendStoreEvent(storeId: string, event: CapiEventInput): Promise<boolean> {
  const cfg = metaAppConfig();
  const conn = await db.metaConnection.findUnique({ where: { storeId } });
  if (!cfg || !conn?.pixelId || !conn.capiEnabled) return false;

  let ok = false;
  let detail = "";
  try {
    const res = await sendCapiEvents(conn.pixelId, decryptStoreToken(conn.accessTokenEnc), [event], {
      version: cfg.graphVersion,
      appSecret: cfg.appSecret,
      testEventCode: conn.testEventCode,
    });
    ok = res.events_received > 0;
    detail = `events_received=${res.events_received} fbtrace_id=${res.fbtrace_id}`;
  } catch (err) {
    detail = err instanceof Error ? err.message : String(err);
    if (err instanceof GraphError && err.isAuthError) {
      await db.metaConnection.update({
        where: { storeId },
        data: { lastError: `Connexion Meta expirée ou révoquée : ${detail}` },
      });
    }
  }

  await db.metaEventLog.create({
    data: { storeId, eventName: event.eventName, eventId: event.eventId, pixelId: conn.pixelId, ok, detail },
  });
  return ok;
}
