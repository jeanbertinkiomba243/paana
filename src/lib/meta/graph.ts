import { createHmac } from "node:crypto";

// Petit client Graph API (sans SDK) : toutes les requêtes passent l'appsecret_proof,
// ce qui empêche l'utilisation d'un token volé depuis une autre app.

export class GraphError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: number,
    public readonly subcode?: number,
    public readonly fbtraceId?: string,
  ) {
    super(message);
  }
  /** Token expiré, révoqué ou mot de passe changé : le marchand doit se reconnecter. */
  get isAuthError() {
    return this.code === 190 || this.code === 102;
  }
}

export type FetchLike = typeof fetch;

export interface GraphOptions {
  version: string;
  appSecret: string;
  fetchImpl?: FetchLike;
}

export function appSecretProof(accessToken: string, appSecret: string) {
  return createHmac("sha256", appSecret).update(accessToken).digest("hex");
}

// META_GRAPH_HOST ne sert qu'aux tests locaux (faux serveur Graph). Laisser vide en production.
const GRAPH_HOST = (process.env.META_GRAPH_HOST || "https://graph.facebook.com").replace(/\/$/, "");

export function graphUrl(version: string, path: string) {
  return `${GRAPH_HOST}/${version}/${path.replace(/^\//, "")}`;
}

async function parse<T>(res: Response): Promise<T> {
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || json.error) {
    const e = (json.error ?? {}) as Record<string, unknown>;
    throw new GraphError(
      String(e.error_user_msg ?? e.message ?? `Erreur Graph API HTTP ${res.status}`),
      res.status,
      e.code as number | undefined,
      e.error_subcode as number | undefined,
      e.fbtrace_id as string | undefined,
    );
  }
  return json as T;
}

export async function graphGet<T>(
  path: string,
  accessToken: string,
  params: Record<string, string>,
  opts: GraphOptions,
): Promise<T> {
  const url = new URL(graphUrl(opts.version, path));
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", accessToken);
  url.searchParams.set("appsecret_proof", appSecretProof(accessToken, opts.appSecret));
  const res = await (opts.fetchImpl ?? fetch)(url, { cache: "no-store" });
  return parse<T>(res);
}

export async function graphPost<T>(path: string, accessToken: string, body: object, opts: GraphOptions): Promise<T> {
  const res = await (opts.fetchImpl ?? fetch)(graphUrl(opts.version, path), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ...body,
      access_token: accessToken,
      appsecret_proof: appSecretProof(accessToken, opts.appSecret),
    }),
    cache: "no-store",
  });
  return parse<T>(res);
}

/** Parcourt la pagination "paging.next" (limite de sécurité : 10 pages). */
export async function graphGetAll<T>(
  path: string,
  accessToken: string,
  params: Record<string, string>,
  opts: GraphOptions,
): Promise<T[]> {
  const out: T[] = [];
  let page = await graphGet<{ data: T[]; paging?: { cursors?: { after?: string }; next?: string } }>(
    path,
    accessToken,
    { limit: "100", ...params },
    opts,
  );
  for (let i = 0; i < 10; i++) {
    out.push(...page.data);
    const after = page.paging?.next ? page.paging.cursors?.after : undefined;
    if (!after) break;
    page = await graphGet(path, accessToken, { limit: "100", ...params, after }, opts);
  }
  return out;
}

export interface AdAccount {
  id: string; // "act_123"
  account_id: string;
  name: string;
  account_status: number; // 1 = actif
  currency?: string;
}
export interface AdsPixel {
  id: string;
  name: string;
  last_fired_time?: string;
}

export function listAdAccounts(token: string, opts: GraphOptions) {
  return graphGetAll<AdAccount>("me/adaccounts", token, { fields: "id,account_id,name,account_status,currency" }, opts);
}

export function listPixels(adAccountId: string, token: string, opts: GraphOptions) {
  return graphGetAll<AdsPixel>(`${adAccountId}/adspixels`, token, { fields: "id,name,last_fired_time" }, opts);
}

export function getMe(token: string, opts: GraphOptions) {
  return graphGet<{ id: string; name: string }>("me", token, { fields: "id,name" }, opts);
}

export async function getGrantedScopes(token: string, opts: GraphOptions): Promise<string[]> {
  const res = await graphGet<{ data: { permission: string; status: string }[] }>("me/permissions", token, {}, opts);
  return res.data.filter((p) => p.status === "granted").map((p) => p.permission);
}
