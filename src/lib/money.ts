export const CURRENCIES = ["XAF", "CDF", "EUR", "USD"] as const;

export function currencyDecimals(currency: string): number {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

/** Montant en unité mineure -> nombre décimal (ce que Meta attend dans "value"). */
export function toMajor(minor: number, currency: string): number {
  return minor / 10 ** currencyDecimals(currency);
}

export function toMinor(major: number, currency: string): number {
  return Math.round(major * 10 ** currencyDecimals(currency));
}

export function formatMoney(minor: number, currency: string): string {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(toMajor(minor, currency));
}

export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
