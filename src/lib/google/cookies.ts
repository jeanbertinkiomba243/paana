// Lecture des cookies posés par gtag.js (Google Analytics / Google Ads) sur le domaine de la boutique.

/** _ga = "GA1.1.1234567890.1700000000" -> client_id GA4 "1234567890.1700000000". */
export function clientIdFromGaCookie(value: string | undefined): string | undefined {
  const m = value?.match(/^GA\d\.\d+\.(\d+\.\d+)$/);
  return m?.[1];
}

/** Nom du cookie de session GA4 pour un tag : G-ABC123 -> _ga_ABC123. */
export const sessionCookieName = (measurementId: string) => `_ga_${measurementId.replace(/^G-/, "")}`;

/**
 * Identifiant de session GA4 depuis le cookie _ga_<ID>. Deux formats existent :
 * "GS1.1.1700000000.3.1.…" (ancien) et "GS2.1.s1700000000$o3$g1$t…" (nouveau).
 */
export function sessionIdFromCookie(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const v2 = value.match(/^GS2\.\d+\.(?:.*\$)?s(\d+)/);
  if (v2) return v2[1];
  const v1 = value.match(/^GS1\.\d+\.(\d+)\./);
  return v1?.[1];
}

/** _gcl_aw = "GCL.1700000000.<gclid>" (posé par le tag Google Ads lors d'un clic publicitaire). */
export function gclidFromCookie(value: string | undefined): string | undefined {
  const m = value?.match(/^GCL\.\d+\.(.+)$/);
  return m?.[1];
}

/** client_id de secours quand gtag.js n'a pas pu poser _ga (bloqueur de pubs…). */
export function randomClientId(now = Date.now()) {
  return `${Math.floor(Math.random() * 2_147_483_647)}.${Math.floor(now / 1000)}`;
}
