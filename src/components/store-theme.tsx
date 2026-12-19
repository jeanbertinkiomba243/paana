import Link from "next/link";
import { formatMoney } from "@/lib/money";
import { themeCssVars, whatsappLink, type ThemeSettings } from "@/lib/theme";

/**
 * Habillage de la vitrine selon le thème du marchand.
 * Composants purs : utilisés par la vraie boutique ET par l'aperçu en direct de l'éditeur.
 */

export type ThemedStoreInfo = { name: string; slug: string };

export function ThemedStore({
  store,
  theme,
  children,
  className = "",
}: {
  store: ThemedStoreInfo;
  theme: ThemeSettings;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`storefront @container flex flex-col ${className}`}
      style={themeCssVars(theme) as React.CSSProperties}
      data-card-style={theme.cardStyle}
    >
      {theme.announcement && (
        <p className="bg-(--st-accent) px-4 py-2 text-center text-sm font-medium text-(--st-on-accent)">
          {theme.announcement}
        </p>
      )}
      <StoreHeader store={store} theme={theme} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
      <StoreFooter store={store} theme={theme} />
    </div>
  );
}

function Logo({ store, theme }: { store: ThemedStoreInfo; theme: ThemeSettings }) {
  return (
    <Link href={`/s/${store.slug}`} className="flex items-center gap-3 text-xl font-bold tracking-tight">
      {theme.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={theme.logoUrl} alt={store.name} className="h-10 w-auto max-w-48 object-contain" />
      ) : (
        store.name
      )}
    </Link>
  );
}

function CartLink({ store }: { store: ThemedStoreInfo }) {
  return (
    <Link href={`/s/${store.slug}/cart`} className="btn-secondary">
      Panier
    </Link>
  );
}

export function StoreHeader({ store, theme }: { store: ThemedStoreInfo; theme: ThemeSettings }) {
  return (
    <header className="border-b border-(--st-border) bg-(--st-surface)">
      {theme.header === "centre" ? (
        <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center px-6 py-5">
          <span />
          <Logo store={store} theme={theme} />
          <span className="justify-self-end">
            <CartLink store={store} />
          </span>
        </div>
      ) : (
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Logo store={store} theme={theme} />
          <CartLink store={store} />
        </div>
      )}
    </header>
  );
}

export function StoreFooter({ store, theme }: { store: ThemedStoreInfo; theme: ThemeSettings }) {
  const wa = whatsappLink(theme.social.whatsapp);
  const links = [
    theme.social.facebook && { href: theme.social.facebook, label: "Facebook" },
    theme.social.instagram && { href: theme.social.instagram, label: "Instagram" },
    theme.social.tiktok && { href: theme.social.tiktok, label: "TikTok" },
    wa && { href: wa, label: "WhatsApp" },
  ].filter(Boolean) as { href: string; label: string }[];
  return (
    <footer className="border-t border-(--st-border) bg-(--st-surface)">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8 text-sm text-(--st-muted) @2xl:flex-row @2xl:items-start @2xl:justify-between">
        <div className="max-w-md space-y-1">
          <p className="font-semibold text-(--st-text)">{store.name}</p>
          {theme.footerText && <p className="whitespace-pre-line">{theme.footerText}</p>}
        </div>
        {links.length > 0 && (
          <ul className="flex flex-wrap gap-4">
            {links.map((l) => (
              <li key={l.label}>
                <a href={l.href} target="_blank" rel="noopener noreferrer" className="hover:text-brand hover:underline">
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </footer>
  );
}

export function StoreHero({ store, theme }: { store: ThemedStoreInfo; theme: ThemeSettings }) {
  const h = theme.hero;
  if (!h.enabled) return null;
  const title = h.title || store.name;
  const withImage = Boolean(h.imageUrl);
  return (
    <section
      className={`relative mb-10 overflow-hidden rounded-xl ${withImage ? "text-white" : "border border-(--st-border) bg-(--st-surface)"}`}
    >
      {withImage && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={h.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/40 to-black/10" />
        </>
      )}
      <div className={`relative max-w-2xl space-y-4 px-8 ${withImage ? "py-20 @2xl:py-28" : "py-14"}`}>
        <h1 className="text-3xl font-bold leading-tight @2xl:text-5xl">{title}</h1>
        {h.subtitle && <p className={`text-lg ${withImage ? "text-white/85" : "text-(--st-muted)"}`}>{h.subtitle}</p>}
        {h.buttonLabel && (
          <a href="#produits" className="btn px-6 py-3 text-base">
            {h.buttonLabel}
          </a>
        )}
      </div>
    </section>
  );
}

export type GridProduct = { id: string; slug: string; title: string; priceMinor: number; imageUrl: string | null };

// Requêtes de conteneur (@…) plutôt que d'écran : l'aperçu « mobile » de l'éditeur se replie comme un vrai téléphone.
const COLS = { 2: "@2xl:grid-cols-2", 3: "@2xl:grid-cols-2 @5xl:grid-cols-3", 4: "grid-cols-2 @5xl:grid-cols-4" } as const;

export function ProductGrid({
  store,
  theme,
  currency,
  products,
}: {
  store: ThemedStoreInfo;
  theme: ThemeSettings;
  currency: string;
  products: GridProduct[];
}) {
  return (
    <ul id="produits" className={`grid scroll-mt-8 gap-6 ${COLS[theme.columns]}`}>
      {products.map((p) => (
        <li key={p.id}>
          <Link href={`/s/${store.slug}/p/${p.slug}`} className="product-card group block overflow-hidden">
            {p.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={p.imageUrl}
                alt={p.title}
                className="product-media aspect-square w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="product-media aspect-square w-full bg-(--st-placeholder)" />
            )}
            <div className="product-body">
              <p className="font-medium group-hover:underline">{p.title}</p>
              <p className="text-sm text-brand">{formatMoney(p.priceMinor, currency)}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
