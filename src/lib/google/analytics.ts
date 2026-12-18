import { googleRequest, type FetchLike } from "./http";

// Google Analytics Admin API v1beta (lister les propriétés / flux, créer le secret Measurement Protocol)
// et Measurement Protocol GA4 (événements côté serveur).

const ADMIN = "https://analyticsadmin.googleapis.com/v1beta";

export interface Ga4Property {
  property: string; // "properties/123"
  displayName: string;
  account: string; // "accounts/1"
  accountName: string;
}

export interface Ga4WebStream {
  name: string; // "properties/123/dataStreams/456"
  displayName: string;
  measurementId: string; // "G-XXXX"
  defaultUri?: string;
}

/** Toutes les propriétés GA4 accessibles par le compte Google du marchand. */
export async function listGa4Properties(accessToken: string, fetchImpl?: FetchLike): Promise<Ga4Property[]> {
  const out: Ga4Property[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 10; i++) {
    const url = new URL(`${ADMIN}/accountSummaries`);
    url.searchParams.set("pageSize", "200");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const res = await googleRequest<{
      accountSummaries?: {
        account: string;
        displayName: string;
        propertySummaries?: { property: string; displayName: string }[];
      }[];
      nextPageToken?: string;
    }>(url, { accessToken, fetchImpl });
    for (const a of res.accountSummaries ?? []) {
      for (const p of a.propertySummaries ?? []) {
        out.push({ property: p.property, displayName: p.displayName, account: a.account, accountName: a.displayName });
      }
    }
    pageToken = res.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

export async function listWebStreams(property: string, accessToken: string, fetchImpl?: FetchLike): Promise<Ga4WebStream[]> {
  if (!/^properties\/\d+$/.test(property)) return [];
  const res = await googleRequest<{
    dataStreams?: {
      name: string;
      type: string;
      displayName: string;
      webStreamData?: { measurementId: string; defaultUri?: string };
    }[];
  }>(`${ADMIN}/${property}/dataStreams?pageSize=200`, { accessToken, fetchImpl });
  return (res.dataStreams ?? []).flatMap((s) =>
    s.type === "WEB_DATA_STREAM" && s.webStreamData?.measurementId
      ? [
          {
            name: s.name,
            displayName: s.displayName,
            measurementId: s.webStreamData.measurementId,
            defaultUri: s.webStreamData.defaultUri,
          },
        ]
      : [],
  );
}

// Texte exact exigé par Google avant de pouvoir créer un secret Measurement Protocol.
export const USER_DATA_ACK =
  "I acknowledge that I have the necessary privacy disclosures and rights from my end users for the collection and processing of their data, including the association of such data with the visitation information Google Analytics collects from my site and/or app property.";

const SECRET_NAME = "PAANA";

/**
 * Renvoie le secret Measurement Protocol « PAANA » du flux, en le créant si besoin.
 * Nécessite le rôle Éditeur sur la propriété.
 */
export async function ensureMeasurementProtocolSecret(
  property: string,
  stream: string,
  accessToken: string,
  fetchImpl?: FetchLike,
): Promise<string> {
  const base = `${ADMIN}/${stream}/measurementProtocolSecrets`;
  const existing = await googleRequest<{
    measurementProtocolSecrets?: { name: string; displayName: string; secretValue: string }[];
  }>(base, { accessToken, fetchImpl });
  const found = existing.measurementProtocolSecrets?.find((s) => s.displayName === SECRET_NAME);
  if (found?.secretValue) return found.secretValue;

  await googleRequest(`${ADMIN}/${property}:acknowledgeUserDataCollection`, {
    accessToken,
    body: { acknowledgement: USER_DATA_ACK },
    fetchImpl,
  });
  const created = await googleRequest<{ secretValue: string }>(base, {
    accessToken,
    body: { displayName: SECRET_NAME },
    fetchImpl,
  });
  return created.secretValue;
}

// ---- Measurement Protocol ----

export interface Ga4Item {
  item_id: string;
  item_name?: string;
  price?: number;
  quantity?: number;
}

export interface Ga4EventParams {
  currency?: string;
  value?: number;
  transaction_id?: string;
  items?: Ga4Item[];
  session_id?: string;
  engagement_time_msec?: number;
  debug_mode?: boolean;
  [k: string]: unknown;
}

export interface MpPayload {
  client_id: string;
  user_id?: string;
  timestamp_micros?: number;
  user_data?: { sha256_email_address?: string[]; sha256_phone_number?: string[] };
  events: { name: string; params: Ga4EventParams }[];
}

const MP_HOST = "https://www.google-analytics.com";

/**
 * Envoie au flux GA4 DE LA BOUTIQUE. Avec debug=true, utilise le serveur de validation
 * (rien n'est enregistré) et renvoie les messages de validation.
 */
export async function sendMeasurementProtocol(
  measurementId: string,
  apiSecret: string,
  payload: MpPayload,
  opts: { debug?: boolean; fetchImpl?: FetchLike } = {},
): Promise<{ validationMessages: { description: string }[] }> {
  const url = new URL(`${MP_HOST}${opts.debug ? "/debug" : ""}/mp/collect`);
  url.searchParams.set("measurement_id", measurementId);
  url.searchParams.set("api_secret", apiSecret);
  const res = await (opts.fetchImpl ?? fetch)(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Measurement Protocol HTTP ${res.status}`);
  if (!opts.debug) return { validationMessages: [] };
  return (await res.json().catch(() => ({ validationMessages: [] }))) as { validationMessages: { description: string }[] };
}
