// Petit client HTTP pour les API Google (sans SDK), avec erreurs lisibles.

export type FetchLike = typeof fetch;

export class GoogleApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly reason?: string,
  ) {
    super(message);
  }
  /** Refresh token révoqué / expiré, ou accès retiré : le marchand doit se reconnecter. */
  get isAuthError() {
    if (this.reason === "invalid_client") return false; // problème de config PAANA, pas du marchand
    return this.status === 401 || this.reason === "invalid_grant" || this.reason === "UNAUTHENTICATED";
  }
}

/** Extrait un message utile des différents formats d'erreur Google (OAuth, REST, Google Ads). */
export function errorFrom(json: Record<string, unknown>, status: number): GoogleApiError {
  if (typeof json.error === "string") {
    return new GoogleApiError(String(json.error_description ?? json.error), status, json.error);
  }
  const e = (json.error ?? {}) as {
    message?: string;
    status?: string;
    details?: { errors?: { message?: string; errorCode?: Record<string, string> }[] }[];
  };
  const adsError = e.details?.flatMap((d) => d.errors ?? [])[0];
  const message = adsError?.message ?? e.message ?? `Erreur API Google HTTP ${status}`;
  const reason = adsError?.errorCode ? Object.values(adsError.errorCode)[0] : e.status;
  return new GoogleApiError(message, status, reason);
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  accessToken?: string;
  headers?: Record<string, string>;
  body?: unknown;
  form?: Record<string, string>;
  fetchImpl?: FetchLike;
}

export async function googleRequest<T>(url: string | URL, o: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { ...o.headers };
  if (o.accessToken) headers.authorization = `Bearer ${o.accessToken}`;
  let body: string | undefined;
  if (o.form) {
    headers["content-type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(o.form).toString();
  } else if (o.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(o.body);
  }
  const res = await (o.fetchImpl ?? fetch)(url, {
    method: o.method ?? (body ? "POST" : "GET"),
    headers,
    body,
    cache: "no-store",
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    if (!res.ok) throw new GoogleApiError(`Erreur API Google HTTP ${res.status}`, res.status);
  }
  if (!res.ok || json.error) throw errorFrom(json, res.status);
  return json as T;
}
