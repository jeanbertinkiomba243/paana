import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  contrastWarnings,
  readableOn,
  resolveTheme,
  themeCssVars,
  themeSettingsSchema,
  THEME_IDS,
  THEMES,
  whatsappLink,
} from "./theme";

describe("thèmes de boutique", () => {
  it("chaque thème prédéfini est valide et lisible", () => {
    for (const id of THEME_IDS) {
      const t = THEMES[id].settings;
      expect(themeSettingsSchema.safeParse(t).success, id).toBe(true);
      expect(contrastWarnings(t.colors), id).toEqual([]);
    }
  });

  it("boutique sans réglage : thème par défaut", () => {
    expect(resolveTheme("classique", {})).toEqual(THEMES.classique.settings);
    expect(resolveTheme("inconnu", null)).toEqual(THEMES.classique.settings);
  });

  it("fusionne les personnalisations avec le thème et ignore les valeurs invalides", () => {
    const t = resolveTheme("nuit", {
      colors: { primary: "#ff0000", text: "rouge" },
      columns: 7,
      font: "elegante",
      hero: { title: "Soldes", enabled: "oui" },
      social: { whatsapp: "+242 06 123 45 67" },
      champInconnu: true,
    });
    expect(t.colors.primary).toBe("#ff0000");
    expect(t.colors.text).toBe(THEMES.nuit.settings.colors.text);
    expect(t.columns).toBe(THEMES.nuit.settings.columns);
    expect(t.font).toBe("elegante");
    expect(t.hero.title).toBe("Soldes");
    expect(t.hero.enabled).toBe(true);
    expect(t.social.whatsapp).toBe("+242 06 123 45 67");
    expect(t).not.toHaveProperty("champInconnu");
  });

  it("refuse les liens non web (javascript:, data:)", () => {
    const bad = { ...THEMES.classique.settings, logoUrl: "javascript:alert(1)" };
    expect(themeSettingsSchema.safeParse(bad).success).toBe(false);
    expect(resolveTheme("classique", { logoUrl: "data:text/html,x" }).logoUrl).toBe("");
  });

  it("choisit un texte lisible sur la couleur principale", () => {
    expect(readableOn("#000000")).toBe("#ffffff");
    expect(readableOn("#a3e635")).toBe("#111111");
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(themeCssVars(THEMES.nuit.settings)["--color-on-brand"]).toBe("#111111");
  });

  it("signale un texte illisible", () => {
    const c = { ...THEMES.classique.settings.colors, text: "#f1f5f9" };
    expect(contrastWarnings(c).length).toBeGreaterThan(0);
  });

  it("lien WhatsApp", () => {
    expect(whatsappLink("+242 06 123 45 67")).toBe("https://wa.me/242061234567");
    expect(whatsappLink("123")).toBeNull();
  });
});
