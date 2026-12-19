import { googleRequest, GoogleApiError, type FetchLike } from "./http";

// Google Ads API (REST, sans SDK). Chaque appel porte le token OAuth DU MARCHAND : on ne voit
// que ses comptes à lui. L'accès API est rattaché au projet Google Cloud de PAANA (client OAuth) ;
// le developer token n'est envoyé que s'il est configuré (ancien modèle).

export interface AdsContext {
  accessToken: string;
  developerToken?: string;
  version: string; // "v26"
  loginCustomerId?: string; // compte administrateur (MCC) par lequel passe l'accès
  fetchImpl?: FetchLike;
}

const host = "https://googleads.googleapis.com";
const digits = (id: string) => id.replace(/\D/g, "");

function headers(ctx: AdsContext) {
  return {
    ...(ctx.developerToken ? { "developer-token": ctx.developerToken } : {}),
    ...(ctx.loginCustomerId ? { "login-customer-id": digits(ctx.loginCustomerId) } : {}),
  };
}

export async function adsSearch<T>(customerId: string, query: string, ctx: AdsContext): Promise<T[]> {
  const out: T[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 10; i++) {
    const res = await googleRequest<{ results?: T[]; nextPageToken?: string }>(
      `${host}/${ctx.version}/customers/${digits(customerId)}/googleAds:search`,
      {
        accessToken: ctx.accessToken,
        headers: headers(ctx),
        body: { query, ...(pageToken ? { pageToken } : {}) },
        fetchImpl: ctx.fetchImpl,
      },
    );
    out.push(...(res.results ?? []));
    pageToken = res.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

export interface AdsCustomer {
  id: string; // "1234567890"
  name: string;
  currency?: string;
  loginCustomerId: string; // compte par lequel on y accède (lui-même ou son MCC)
}

/**
 * Comptes Google Ads (non administrateurs) que le marchand peut utiliser :
 * ses comptes directs + les comptes clients de ses comptes administrateurs (1 niveau).
 */
export async function listAdsCustomers(ctx: Omit<AdsContext, "loginCustomerId">): Promise<AdsCustomer[]> {
  const { resourceNames = [] } = await googleRequest<{ resourceNames?: string[] }>(
    `${host}/${ctx.version}/customers:listAccessibleCustomers`,
    { accessToken: ctx.accessToken, headers: headers(ctx), fetchImpl: ctx.fetchImpl },
  );
  const byId = new Map<string, AdsCustomer>();
  for (const rn of resourceNames.slice(0, 20)) {
    const root = digits(rn);
    let rows: {
      customerClient: {
        id: string;
        descriptiveName?: string;
        manager?: boolean;
        level?: string;
        currencyCode?: string;
      };
    }[];
    try {
      rows = await adsSearch(
        root,
        "SELECT customer_client.id, customer_client.descriptive_name, customer_client.manager, " +
          "customer_client.level, customer_client.currency_code FROM customer_client " +
          "WHERE customer_client.level <= 1 AND customer_client.status = 'ENABLED'",
        { ...ctx, loginCustomerId: root },
      );
    } catch (err) {
      if (err instanceof GoogleApiError && err.isAuthError) throw err;
      continue; // compte désactivé, en attente, etc.
    }
    for (const { customerClient: c } of rows) {
      if (c.manager) continue;
      const id = digits(String(c.id));
      // Accès direct préféré à l'accès via un administrateur.
      if (byId.has(id) && id !== root) continue;
      byId.set(id, { id, name: c.descriptiveName || id, currency: c.currencyCode, loginCustomerId: root });
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export interface AdsConversionAction {
  resourceName: string; // "customers/123/conversionActions/456"
  id: string;
  name: string;
  category?: string;
  sendTo?: string; // "AW-123/label" pour gtag
}

/** Extrait "AW-123456789/AbC-D_efG" du snippet d'événement fourni par Google Ads. */
export function sendToFromSnippet(snippet: string | undefined): string | undefined {
  return snippet?.match(/['"]send_to['"]\s*:\s*['"](AW-\d+\/[\w-]+)['"]/)?.[1];
}

/** Actions de conversion « site Web » actives du compte (on garde celles qui ont un tag). */
export async function listWebConversionActions(customerId: string, ctx: AdsContext): Promise<AdsConversionAction[]> {
  const rows = await adsSearch<{
    conversionAction: {
      resourceName: string;
      id: string;
      name: string;
      category?: string;
      tagSnippets?: { eventSnippet?: string }[];
    };
  }>(
    customerId,
    "SELECT conversion_action.resource_name, conversion_action.id, conversion_action.name, " +
      "conversion_action.category, conversion_action.tag_snippets FROM conversion_action " +
      "WHERE conversion_action.status = 'ENABLED' AND conversion_action.type = 'WEBPAGE'",
    ctx,
  );
  return rows.map(({ conversionAction: a }) => ({
    resourceName: a.resourceName,
    id: String(a.id),
    name: a.name,
    category: a.category,
    sendTo: a.tagSnippets?.map((t) => sendToFromSnippet(t.eventSnippet)).find(Boolean),
  }));
}

/** "2026-12-18 23:09:40+00:00" : format de date exigé par Google Ads. */
export function adsDateTime(d: Date) {
  return d.toISOString().replace("T", " ").replace(/\.\d+Z$/, "+00:00");
}

export interface EnhancementInput {
  conversionAction: string;
  orderId: string; // = transaction_id envoyé par le tag sur la page de remerciement
  hashedEmail?: string;
  hashedPhone?: string;
  userAgent?: string;
  gclid?: string;
  conversionTime: Date;
}

export function buildEnhancement(e: EnhancementInput) {
  const userIdentifiers = [
    ...(e.hashedEmail ? [{ hashedEmail: e.hashedEmail }] : []),
    ...(e.hashedPhone ? [{ hashedPhoneNumber: e.hashedPhone }] : []),
  ];
  return {
    adjustmentType: "ENHANCEMENT",
    conversionAction: e.conversionAction,
    orderId: e.orderId,
    userIdentifiers,
    ...(e.userAgent ? { userAgent: e.userAgent } : {}),
    ...(e.gclid ? { gclidDateTimePair: { gclid: e.gclid, conversionDateTime: adsDateTime(e.conversionTime) } } : {}),
  };
}

/**
 * Conversions améliorées pour le Web : complète, par order_id, la conversion déjà
 * enregistrée par le tag avec les données client hachées.
 */
export async function uploadEnhancements(customerId: string, items: EnhancementInput[], ctx: AdsContext) {
  const res = await googleRequest<{
    partialFailureError?: { message?: string };
    results?: unknown[];
  }>(`${host}/${ctx.version}/customers/${digits(customerId)}:uploadConversionAdjustments`, {
    accessToken: ctx.accessToken,
    headers: headers(ctx),
    body: { conversionAdjustments: items.map(buildEnhancement), partialFailure: true },
    fetchImpl: ctx.fetchImpl,
  });
  if (res.partialFailureError?.message) throw new GoogleApiError(res.partialFailureError.message, 400, "PARTIAL_FAILURE");
  return res;
}
