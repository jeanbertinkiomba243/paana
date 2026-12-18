import { createHash } from "node:crypto";

// Normalisation + SHA-256 des données client, selon les règles Google
// (conversions améliorées Google Ads et « user-provided data » GA4).

export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 1) return email;
  const [local, domain] = [email.slice(0, at), email.slice(at + 1)];
  if (domain === "gmail.com" || domain === "googlemail.com") {
    return `${local.split("+")[0].replace(/\./g, "")}@${domain}`;
  }
  return email;
}

/** Format E.164 (+242061234567) ; undefined si le numéro n'a pas d'indicatif pays exploitable. */
export function normalizePhoneE164(raw: string): string | undefined {
  const digits = raw.replace(/\D/g, "").replace(/^00/, "");
  const e164 = `+${digits}`;
  return /^\+[1-9]\d{6,14}$/.test(e164) ? e164 : undefined;
}

export function hashedEmail(raw?: string) {
  return raw?.trim() ? sha256(normalizeEmail(raw)) : undefined;
}
export function hashedPhone(raw?: string) {
  const p = raw ? normalizePhoneE164(raw) : undefined;
  return p ? sha256(p) : undefined;
}
