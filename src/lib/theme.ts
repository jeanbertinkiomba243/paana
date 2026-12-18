import { z } from "zod";

/**
 * Thèmes de boutique : chaque marchand choisit un thème de départ puis le
 * personnalise (couleurs, police, logo, bannière, mise en page…).
 * Ce module est partagé serveur / navigateur (aperçu en direct) : pas d'import serveur ici.
 */

export const FONTS = {
  moderne: { label: "Moderne", stack: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif' },
  elegante: { label: "Élégante", stack: '"Playfair Display", Georgia, "Times New Roman", serif' },
  arrondie: { label: "Arrondie", stack: 'ui-rounded, "SF Pro Rounded", "Nunito", "Trebuchet MS", sans-serif' },
  geometrique: { label: "Géométrique", stack: 'Futura, "Century Gothic", "Avenir Next", "Montserrat", sans-serif' },
  machine: { label: "Machine à écrire", stack: 'ui-monospace, "Courier New", monospace' },
} as const;
export type FontId = keyof typeof FONTS;

export const RADII = { carre: "0px", doux: "8px", arrondi: "16px", pilule: "28px" } as const;
export type RadiusId = keyof typeof RADII;

const hex = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Couleur au format #RRGGBB");
const optionalUrl = z.union([z.url({ protocol: /^https?$/ }), z.literal("")]);
const shortText = (max: number) => z.string().trim().max(max);

export const themeSettingsSchema = z.object({
  colors: z.object({
    primary: hex, // boutons, liens, prix mis en avant
    background: hex, // fond de page
    surface: hex, // cartes produits, panier, formulaires
    text: hex,
    accent: hex, // barre d'annonce
  }),
  font: z.enum(Object.keys(FONTS) as [FontId, ...FontId[]]),
  radius: z.enum(Object.keys(RADII) as [RadiusId, ...RadiusId[]]),
  header: z.enum(["gauche", "centre"]),
  cardStyle: z.enum(["bordure", "ombre", "minimal"]),
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  logoUrl: optionalUrl,
  announcement: shortText(140),
  hero: z.object({
    enabled: z.boolean(),
    title: shortText(80),
    subtitle: shortText(200),
    imageUrl: optionalUrl,
    buttonLabel: shortText(30),
  }),
  footerText: shortText(300),
  social: z.object({
    facebook: optionalUrl,
    instagram: optionalUrl,
    tiktok: optionalUrl,
    whatsapp: shortText(20), // numéro au format international, ex. +242061234567
  }),
});
export type ThemeSettings = z.infer<typeof themeSettingsSchema>;

const base: Omit<ThemeSettings, "colors" | "font" | "radius" | "header" | "cardStyle" | "columns"> = {
  logoUrl: "",
  announcement: "",
  hero: { enabled: true, title: "", subtitle: "", imageUrl: "", buttonLabel: "Découvrir" },
  footerText: "",
  social: { facebook: "", instagram: "", tiktok: "", whatsapp: "" },
};

export const THEMES = {
  classique: {
    label: "Classique",
    description: "Clair et net, pour tout type de produit.",
    settings: {
      ...base,
      colors: { primary: "#0f766e", background: "#f8fafc", surface: "#ffffff", text: "#0f172a", accent: "#0f766e" },
      font: "moderne",
      radius: "doux",
      header: "gauche",
      cardStyle: "bordure",
      columns: 3,
    },
  },
  elegance: {
    label: "Élégance",
    description: "Mode, bijoux, cosmétiques : sobre et raffiné.",
    settings: {
      ...base,
      colors: { primary: "#1c1917", background: "#faf7f2", surface: "#ffffff", text: "#1c1917", accent: "#a16207" },
      font: "elegante",
      radius: "carre",
      header: "centre",
      cardStyle: "minimal",
      columns: 3,
      hero: { ...base.hero, buttonLabel: "Voir la collection" },
    },
  },
  nuit: {
    label: "Nuit",
    description: "Fond sombre et couleur vive, pour la tech et le streetwear.",
    settings: {
      ...base,
      colors: { primary: "#a3e635", background: "#09090b", surface: "#18181b", text: "#fafafa", accent: "#7c3aed" },
      font: "geometrique",
      radius: "arrondi",
      header: "gauche",
      cardStyle: "ombre",
      columns: 4,
    },
  },
  marche: {
    label: "Marché",
    description: "Chaleureux et coloré, grandes photos, idéal sur mobile.",
    settings: {
      ...base,
      colors: { primary: "#ea580c", background: "#fff7ed", surface: "#ffffff", text: "#431407", accent: "#15803d" },
      font: "arrondie",
      radius: "pilule",
      header: "centre",
      cardStyle: "ombre",
      columns: 2,
      hero: { ...base.hero, buttonLabel: "Acheter maintenant" },
    },
  },
  minimal: {
    label: "Minimal",
    description: "Noir et blanc, beaucoup d'espace, les produits d'abord.",
    settings: {
      ...base,
      colors: { primary: "#000000", background: "#ffffff", surface: "#ffffff", text: "#111111", accent: "#000000" },
      font: "machine",
      radius: "carre",
      header: "gauche",
      cardStyle: "minimal",
      columns: 4,
      hero: { ...base.hero, enabled: false },
    },
  },
} satisfies Record<string, { label: string; description: string; settings: ThemeSettings }>;

export type ThemeId = keyof typeof THEMES;
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
export const DEFAULT_THEME: ThemeId = "classique";

export const isThemeId = (v: unknown): v is ThemeId => typeof v === "string" && v in THEMES;

/**
 * Réglages effectifs d'une boutique : thème de départ + personnalisations enregistrées.
 * Une valeur invalide (ancienne version, saisie corrompue) retombe sur celle du thème
 * au lieu de casser la vitrine.
 */
export function resolveTheme(themeId: string, saved: unknown): ThemeSettings {
  const preset = THEMES[isThemeId(themeId) ? themeId : DEFAULT_THEME].settings;
  const s = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const pick = <K extends keyof ThemeSettings>(key: K): ThemeSettings[K] => {
    const field = themeSettingsSchema.shape[key];
    const presetValue = preset[key];
    if (presetValue && typeof presetValue === "object" && s[key] && typeof s[key] === "object") {
      // fusion champ par champ pour les objets (couleurs, bannière, réseaux)
      const merged = { ...presetValue } as Record<string, unknown>;
      const inner = (field as unknown as z.ZodObject<Record<string, z.ZodType>>).shape;
      for (const [k, v] of Object.entries(s[key] as Record<string, unknown>)) {
        if (k in inner && inner[k].safeParse(v).success) merged[k] = inner[k].parse(v);
      }
      return merged as ThemeSettings[K];
    }
    const r = field.safeParse(s[key]);
    return (r.success ? r.data : presetValue) as ThemeSettings[K];
  };
  return Object.fromEntries(
    (Object.keys(themeSettingsSchema.shape) as (keyof ThemeSettings)[]).map((k) => [k, pick(k)]),
  ) as ThemeSettings;
}

// ---------- couleurs ----------

function rgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Luminance relative WCAG 2.x. */
export function luminance(h: string) {
  const [r, g, b] = rgb(h).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Texte lisible (noir ou blanc) sur une couleur de fond donnée. */
export function readableOn(bg: string) {
  return contrastRatio(bg, "#ffffff") >= contrastRatio(bg, "#111111") ? "#ffffff" : "#111111";
}

export const isDark = (h: string) => luminance(h) < 0.2;

/** Avertissements affichés au marchand quand un choix de couleurs rend la boutique difficile à lire. */
export function contrastWarnings(c: ThemeSettings["colors"]) {
  const w: string[] = [];
  if (contrastRatio(c.text, c.background) < 4.5) w.push("Le texte est peu lisible sur le fond de page.");
  if (contrastRatio(c.text, c.surface) < 4.5) w.push("Le texte est peu lisible sur les cartes produits.");
  if (contrastRatio(c.primary, c.background) < 3)
    w.push("La couleur principale se distingue mal du fond : les liens et boutons risquent de passer inaperçus.");
  return w;
}

/**
 * Variables CSS appliquées à la vitrine. On redéfinit --color-brand (Tailwind)
 * pour que tous les boutons et liens existants prennent la couleur du marchand.
 */
export function themeCssVars(t: ThemeSettings): Record<string, string> {
  const c = t.colors;
  const mix = (pct: number, other = c.text) => `color-mix(in oklab, ${other} ${pct}%, ${c.surface})`;
  return {
    "--color-brand": c.primary,
    "--color-brand-dark": `color-mix(in oklab, ${c.primary} 82%, ${isDark(c.primary) ? "#ffffff" : "#000000"})`,
    "--color-on-brand": readableOn(c.primary),
    "--st-bg": c.background,
    "--st-surface": c.surface,
    "--st-text": c.text,
    "--st-muted": mix(62),
    "--st-border": mix(14),
    "--st-placeholder": mix(7),
    "--st-accent": c.accent,
    "--st-on-accent": readableOn(c.accent),
    "--st-font": FONTS[t.font].stack,
    "--radius-lg": RADII[t.radius],
    "--radius-xl": t.radius === "pilule" ? "24px" : RADII[t.radius],
  };
}

export function whatsappLink(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 8 ? `https://wa.me/${digits}` : null;
}
