"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { saveDesign, type DesignState } from "@/app/actions/stores";
import {
  contrastWarnings,
  FONTS,
  RADII,
  THEME_IDS,
  THEMES,
  type FontId,
  type RadiusId,
  type ThemeId,
  type ThemeSettings,
} from "@/lib/theme";
import { ProductGrid, StoreHero, ThemedStore, type GridProduct } from "./store-theme";

const DEMO_PRODUCTS: GridProduct[] = [
  { id: "d1", slug: "#", title: "Produit exemple 1", priceMinor: 15000, imageUrl: null },
  { id: "d2", slug: "#", title: "Produit exemple 2", priceMinor: 25000, imageUrl: null },
  { id: "d3", slug: "#", title: "Produit exemple 3", priceMinor: 9500, imageUrl: null },
  { id: "d4", slug: "#", title: "Produit exemple 4", priceMinor: 42000, imageUrl: null },
];

const COLOR_LABELS: Record<keyof ThemeSettings["colors"], string> = {
  primary: "Couleur principale (boutons, prix)",
  background: "Fond de page",
  surface: "Fond des cartes",
  text: "Texte",
  accent: "Barre d'annonce",
};

const RADIUS_LABELS: Record<RadiusId, string> = { carre: "Carrés", doux: "Doux", arrondi: "Arrondis", pilule: "Pilule" };

/** Le choix d'un thème change le style mais garde les textes, le logo et les liens du marchand. */
function applyPreset(id: ThemeId, current: ThemeSettings): ThemeSettings {
  const p = THEMES[id].settings;
  return {
    ...p,
    logoUrl: current.logoUrl,
    announcement: current.announcement,
    hero: { ...current.hero, enabled: p.hero.enabled, buttonLabel: current.hero.buttonLabel || p.hero.buttonLabel },
    footerText: current.footerText,
    social: current.social,
  };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 border-t border-zinc-200 pt-4 first:border-0 first:pt-0">
      <legend className="mb-2 text-sm font-semibold text-zinc-900">{title}</legend>
      {children}
    </fieldset>
  );
}

function Choice<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg bg-zinc-100 p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm ${
            o.value === value ? "bg-white font-medium text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

const PREVIEW_HEIGHT = 760;
const DESKTOP_WIDTH = 1280;
const MOBILE_WIDTH = 390;

/**
 * Affiche la vitrine à sa vraie largeur (1280 px ou 390 px) puis la réduit pour
 * tenir dans le cadre : la mise en page est celle que verront les clients.
 */
function Preview({ device, children }: { device: "ordinateur" | "mobile"; children: React.ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAvailable(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const width = device === "mobile" ? MOBILE_WIDTH : DESKTOP_WIDTH;
  const scale = available ? Math.min(1, available / width) : 1;
  return (
    <div ref={frame} className="overflow-hidden bg-zinc-200" style={{ height: PREVIEW_HEIGHT }}>
      {available > 0 && (
        <div
          className={`origin-top-left overflow-y-auto overflow-x-hidden ${device === "mobile" ? "bg-white shadow-lg" : ""}`}
          style={{
            width,
            height: PREVIEW_HEIGHT / scale,
            transform: `scale(${scale})`,
            marginLeft: device === "mobile" ? (available - width * scale) / 2 : 0,
          }}
        >
          <div inert className="min-h-full">
            {children}
          </div>
        </div>
      )}
    </div>
  );
}

export function DesignEditor({
  store,
  initialThemeId,
  initialSettings,
  products,
}: {
  store: { id: string; name: string; slug: string; currency: string };
  initialThemeId: ThemeId;
  initialSettings: ThemeSettings;
  products: GridProduct[];
}) {
  const [themeId, setThemeId] = useState<ThemeId>(initialThemeId);
  const [s, setS] = useState<ThemeSettings>(initialSettings);
  const [device, setDevice] = useState<"ordinateur" | "mobile">("ordinateur");
  const [state, action, pending] = useActionState<DesignState, FormData>(saveDesign.bind(null, store.id), undefined);
  const [savedSnapshot, setSavedSnapshot] = useState(JSON.stringify([initialThemeId, initialSettings]));
  const submitted = useRef("");
  useEffect(() => {
    if (state?.ok && submitted.current) setSavedSnapshot(submitted.current);
  }, [state]);
  const dirty = JSON.stringify([themeId, s]) !== savedSnapshot;

  const set = <K extends keyof ThemeSettings>(k: K, v: ThemeSettings[K]) => setS((prev) => ({ ...prev, [k]: v }));
  const setColor = (k: keyof ThemeSettings["colors"], v: string) => set("colors", { ...s.colors, [k]: v });
  const setHero = (k: keyof ThemeSettings["hero"], v: string | boolean) => set("hero", { ...s.hero, [k]: v });
  const setSocial = (k: keyof ThemeSettings["social"], v: string) => set("social", { ...s.social, [k]: v });
  const warnings = contrastWarnings(s.colors);
  const previewProducts = products.length > 0 ? products : DEMO_PRODUCTS;

  return (
    <div className="grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
      <form
        action={(fd) => {
          submitted.current = JSON.stringify([themeId, s]);
          return action(fd);
        }}
        className="card space-y-5 self-start xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:overflow-y-auto"
      >
        <input type="hidden" name="themeId" value={themeId} />
        <input type="hidden" name="settings" value={JSON.stringify(s)} />

        <Section title="Thème">
          <div className="grid grid-cols-1 gap-2">
            {THEME_IDS.map((id) => {
              const t = THEMES[id];
              const c = t.settings.colors;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setThemeId(id);
                    setS((prev) => applyPreset(id, prev));
                  }}
                  className={`flex items-center gap-3 rounded-lg border p-3 text-left ${
                    id === themeId ? "border-brand ring-2 ring-brand/20" : "border-zinc-200 hover:border-zinc-300"
                  }`}
                >
                  <span
                    className="flex h-12 w-16 shrink-0 items-end gap-1 rounded-md border border-zinc-200 p-1.5"
                    style={{ background: c.background }}
                  >
                    <span className="h-full flex-1 rounded-sm" style={{ background: c.surface, border: `1px solid ${c.text}22` }} />
                    <span className="h-2/3 flex-1 rounded-sm" style={{ background: c.primary }} />
                    <span className="h-1/3 flex-1 rounded-sm" style={{ background: c.accent }} />
                  </span>
                  <span>
                    <span className="block font-medium" style={{ fontFamily: FONTS[t.settings.font].stack }}>
                      {t.label}
                    </span>
                    <span className="block text-xs text-zinc-500">{t.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="Couleurs">
          {(Object.keys(COLOR_LABELS) as (keyof ThemeSettings["colors"])[]).map((k) => (
            <div key={k} className="flex items-center gap-3">
              <input
                type="color"
                aria-label={COLOR_LABELS[k]}
                value={s.colors[k]}
                onChange={(e) => setColor(k, e.target.value)}
                className="h-9 w-11 shrink-0 cursor-pointer rounded border border-zinc-300 bg-white p-0.5"
              />
              <span className="flex-1 text-sm text-zinc-700">{COLOR_LABELS[k]}</span>
              <input
                className="input w-24 font-mono text-xs"
                defaultValue={s.colors[k]}
                maxLength={7}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  if (/^#[0-9a-fA-F]{6}$/.test(v)) setColor(k, v.toLowerCase());
                }}
                key={s.colors[k]}
              />
            </div>
          ))}
          {warnings.length > 0 && (
            <ul className="space-y-1 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              {warnings.map((w) => (
                <li key={w}>⚠ {w}</li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Style">
          <Field label="Police">
            <select className="input" value={s.font} onChange={(e) => set("font", e.target.value as FontId)}>
              {(Object.keys(FONTS) as FontId[]).map((f) => (
                <option key={f} value={f}>
                  {FONTS[f].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Coins">
            <Choice
              value={s.radius}
              onChange={(v) => set("radius", v)}
              options={(Object.keys(RADII) as RadiusId[]).map((r) => ({ value: r, label: RADIUS_LABELS[r] }))}
            />
          </Field>
          <Field label="En-tête">
            <Choice
              value={s.header}
              onChange={(v) => set("header", v)}
              options={[
                { value: "gauche", label: "Logo à gauche" },
                { value: "centre", label: "Logo centré" },
              ]}
            />
          </Field>
          <Field label="Cartes produits">
            <Choice
              value={s.cardStyle}
              onChange={(v) => set("cardStyle", v)}
              options={[
                { value: "bordure", label: "Bordure" },
                { value: "ombre", label: "Ombre" },
                { value: "minimal", label: "Minimal" },
              ]}
            />
          </Field>
          <Field label="Produits par ligne (ordinateur)">
            <Choice
              value={s.columns}
              onChange={(v) => set("columns", v)}
              options={[
                { value: 2, label: "2" },
                { value: 3, label: "3" },
                { value: 4, label: "4" },
              ]}
            />
          </Field>
        </Section>

        <Section title="Logo et annonce">
          <Field label="URL du logo" hint="Image PNG ou SVG, idéalement sur fond transparent. Vide = nom de la boutique.">
            <input className="input" type="url" value={s.logoUrl} onChange={(e) => set("logoUrl", e.target.value)} />
          </Field>
          <Field label="Barre d'annonce" hint="Ex. : Livraison gratuite à Brazzaville dès 20 000 FCFA">
            <input
              className="input"
              maxLength={140}
              value={s.announcement}
              onChange={(e) => set("announcement", e.target.value)}
            />
          </Field>
        </Section>

        <Section title="Bannière d'accueil">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.hero.enabled} onChange={(e) => setHero("enabled", e.target.checked)} />
            Afficher une bannière en haut de l&apos;accueil
          </label>
          {s.hero.enabled && (
            <>
              <Field label="Titre" hint="Vide = nom de la boutique">
                <input className="input" maxLength={80} value={s.hero.title} onChange={(e) => setHero("title", e.target.value)} />
              </Field>
              <Field label="Sous-titre">
                <textarea
                  className="input"
                  rows={2}
                  maxLength={200}
                  value={s.hero.subtitle}
                  onChange={(e) => setHero("subtitle", e.target.value)}
                />
              </Field>
              <Field label="URL de l'image de fond" hint="Format paysage, au moins 1600 px de large.">
                <input
                  className="input"
                  type="url"
                  value={s.hero.imageUrl}
                  onChange={(e) => setHero("imageUrl", e.target.value)}
                />
              </Field>
              <Field label="Texte du bouton" hint="Vide = pas de bouton">
                <input
                  className="input"
                  maxLength={30}
                  value={s.hero.buttonLabel}
                  onChange={(e) => setHero("buttonLabel", e.target.value)}
                />
              </Field>
            </>
          )}
        </Section>

        <Section title="Pied de page et réseaux">
          <Field label="Texte du pied de page" hint="Adresse, horaires, conditions de livraison…">
            <textarea
              className="input"
              rows={2}
              maxLength={300}
              value={s.footerText}
              onChange={(e) => set("footerText", e.target.value)}
            />
          </Field>
          <Field label="Page Facebook">
            <input className="input" type="url" placeholder="https://facebook.com/…" value={s.social.facebook} onChange={(e) => setSocial("facebook", e.target.value)} />
          </Field>
          <Field label="Instagram">
            <input className="input" type="url" placeholder="https://instagram.com/…" value={s.social.instagram} onChange={(e) => setSocial("instagram", e.target.value)} />
          </Field>
          <Field label="TikTok">
            <input className="input" type="url" placeholder="https://tiktok.com/@…" value={s.social.tiktok} onChange={(e) => setSocial("tiktok", e.target.value)} />
          </Field>
          <Field label="WhatsApp" hint="Numéro avec indicatif, ex. +242061234567">
            <input className="input" type="tel" maxLength={20} value={s.social.whatsapp} onChange={(e) => setSocial("whatsapp", e.target.value)} />
          </Field>
        </Section>

        <div className="sticky -bottom-6 -mx-6 -mb-6 space-y-2 border-t border-zinc-200 bg-white px-6 py-4">
          {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
          {state?.ok && !dirty && <p className="text-sm text-emerald-700">Design publié sur votre boutique.</p>}
          <div className="flex gap-2">
            <button className="btn flex-1" disabled={pending || !dirty}>
              {pending ? "Publication…" : "Publier le design"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={!dirty}
              onClick={() => {
                const [id, saved] = JSON.parse(savedSnapshot) as [ThemeId, ThemeSettings];
                setThemeId(id);
                setS(saved);
              }}
            >
              Annuler
            </button>
          </div>
        </div>
      </form>

      <div className="min-w-0 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm text-zinc-500">
            Aperçu en direct{products.length === 0 && " (produits d'exemple)"}
          </p>
          <div className="w-60">
            <Choice
              value={device}
              onChange={setDevice}
              options={[
                { value: "ordinateur", label: "Ordinateur" },
                { value: "mobile", label: "Mobile" },
              ]}
            />
          </div>
        </div>
        <div className="overflow-hidden rounded-xl border border-zinc-300 bg-zinc-200 shadow-sm">
          <div className="flex items-center gap-1.5 border-b border-zinc-300 bg-zinc-100 px-3 py-2">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
            <span className="ml-3 truncate text-xs text-zinc-500">/s/{store.slug}</span>
          </div>
          <Preview device={device}>
            <ThemedStore store={store} theme={s} className="min-h-[760px]">
              <StoreHero store={store} theme={s} />
              <ProductGrid store={store} theme={s} currency={store.currency} products={previewProducts} />
            </ThemedStore>
          </Preview>
        </div>
      </div>
    </div>
  );
}
