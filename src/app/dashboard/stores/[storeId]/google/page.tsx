import {
  disconnectGoogle,
  saveAdsSelection,
  saveGa4Selection,
  saveGoogleSettings,
  sendGoogleTestEvent,
} from "@/app/actions/google";
import { requireOwnedStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { googleAppConfig } from "@/lib/env";
import { listAdsCustomers, listWebConversionActions, type AdsConversionAction, type AdsCustomer } from "@/lib/google/ads";
import { listGa4Properties, listWebStreams, type Ga4Property, type Ga4WebStream } from "@/lib/google/analytics";
import { SCOPE_ADS, SCOPE_ANALYTICS } from "@/lib/google/oauth";
import { adsContext, googleAccessToken } from "@/lib/google/service";

const ERRORS: Record<string, string> = {
  app_not_configured:
    "Le client OAuth Google de PAANA n'est pas encore configuré (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET). Voir docs/google-setup.md.",
  ads_not_configured:
    "Google Ads n'est pas encore activé sur PAANA (GOOGLE_ADS_ENABLED). Google Analytics fonctionne déjà.",
  invalid_state: "La connexion a expiré ou n'a pas pu être vérifiée. Réessayez.",
  denied: "Connexion annulée sur Google.",
  missing_scopes: "Vous n'avez autorisé ni Google Analytics ni Google Ads. Reconnectez-vous en cochant les accès demandés.",
  token_exchange: "Google a refusé la connexion. Réessayez dans quelques minutes.",
  bad_selection: "Cette propriété, ce compte ou cette conversion n'est pas accessible avec votre compte Google.",
};

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export default async function GooglePage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { store } = await requireOwnedStore((await params).storeId);
  const sp = await searchParams;
  const cfg = googleAppConfig();
  const conn = await db.googleConnection.findUnique({ where: { storeId: store.id } });
  const connectUrl = `/api/google/connect?storeId=${store.id}`;
  const scopes = conn?.grantedScopes.split(" ") ?? [];
  const hasAnalytics = scopes.includes(SCOPE_ANALYTICS);
  const hasAds = scopes.includes(SCOPE_ADS);

  let tokenError: string | null = null;
  let properties: Ga4Property[] = [];
  let streams: Ga4WebStream[] = [];
  let ga4Error: string | null = null;
  let customers: AdsCustomer[] = [];
  let actions: AdsConversionAction[] = [];
  let adsError: string | null = null;
  const selectedProperty = sp.property ?? conn?.ga4PropertyId ?? undefined;
  const selectedCustomer = sp.customer ?? conn?.adsCustomerId ?? undefined;

  if (cfg && conn) {
    let token: string | null = null;
    try {
      token = await googleAccessToken(conn, cfg);
    } catch (err) {
      tokenError = message(err);
    }
    if (token && hasAnalytics) {
      try {
        properties = await listGa4Properties(token);
        const p = properties.find((x) => x.property === selectedProperty) ?? properties[0];
        if (p) streams = await listWebStreams(p.property, token);
      } catch (err) {
        ga4Error = message(err);
      }
    }
    const ctx = token ? adsContext(cfg, token) : null;
    if (ctx && hasAds) {
      try {
        customers = await listAdsCustomers(ctx);
        const c = customers.find((x) => x.id === selectedCustomer) ?? customers[0];
        if (c) actions = await listWebConversionActions(c.id, { ...ctx, loginCustomerId: c.loginCustomerId });
      } catch (err) {
        adsError = message(err);
      }
    }
  }
  const activeProperty = properties.find((p) => p.property === selectedProperty) ?? properties[0];
  const activeCustomer = customers.find((c) => c.id === selectedCustomer) ?? customers[0];

  const [logs, pending, failed] = conn
    ? await Promise.all([
        db.googleEventLog.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: 10 }),
        db.order.count({ where: { storeId: store.id, googleAdsUpload: "PENDING" } }),
        db.order.count({ where: { storeId: store.id, googleAdsUpload: "FAILED" } }),
      ])
    : [[], 0, 0];

  return (
    <div className="space-y-6">
      {sp.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{ERRORS[sp.error] ?? sp.error}</p>}
      {sp.connected && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">Compte Google connecté.</p>}
      {sp.saved && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">Configuration enregistrée.</p>}
      {!cfg && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{ERRORS.app_not_configured}</p>}
      {cfg && !cfg.adsEnabled && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{ERRORS.ads_not_configured}</p>
      )}

      {!conn ? (
        <section className="card space-y-3">
          <h2 className="text-lg font-semibold">Connecter Google à {store.name}</h2>
          <p className="text-sm text-zinc-600">
            Connectez votre compte Google pour choisir votre propriété Google Analytics 4 et votre compte Google Ads.
            PAANA installera votre balise Google sur la boutique, suivra les vues produit, ajouts au panier,
            commandes et achats, et enverra aussi les achats côté serveur pour un suivi plus fiable.
          </p>
          <a href={connectUrl} className="btn" aria-disabled={!cfg}>
            Connecter Google
          </a>
        </section>
      ) : (
        <>
          <section className="card space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Compte Google : {conn.googleEmail}</h2>
              <div className="flex gap-2">
                <a href={connectUrl} className="btn-secondary">Reconnecter</a>
                <form action={disconnectGoogle.bind(null, store.id)}>
                  <button className="btn-secondary text-red-600">Déconnecter</button>
                </form>
              </div>
            </div>
            <p className="text-sm text-zinc-600">
              Accès autorisés : {hasAnalytics ? "Google Analytics" : ""}
              {hasAnalytics && hasAds ? " · " : ""}
              {hasAds ? "Google Ads" : ""}
              {!hasAnalytics && !hasAds ? "aucun" : ""}
            </p>
            {(conn.lastError || tokenError) && (
              <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {tokenError ?? conn.lastError}
                {tokenError ? " — cliquez sur « Reconnecter »." : ""}
              </p>
            )}
          </section>

          <section className="card space-y-4">
            <h2 className="text-lg font-semibold">Google Analytics 4</h2>
            {!hasAnalytics ? (
              <p className="text-sm text-zinc-600">Accès Google Analytics non autorisé. Cliquez sur « Reconnecter ».</p>
            ) : tokenError ? (
              <p className="text-sm text-zinc-600">Liste indisponible : la connexion Google est en erreur (voir plus haut).</p>
            ) : ga4Error ? (
              <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{ga4Error}</p>
            ) : properties.length === 0 ? (
              <p className="text-sm text-zinc-600">
                Aucune propriété GA4 sur ce compte Google. Créez-en une sur analytics.google.com, avec un flux Web
                pointant vers votre boutique, puis rechargez cette page.
              </p>
            ) : (
              <>
                <form method="get" className="flex items-end gap-2">
                  <input type="hidden" name="customer" value={selectedCustomer ?? ""} />
                  <div className="flex-1">
                    <label className="label" htmlFor="property">Propriété</label>
                    <select className="input" id="property" name="property" defaultValue={activeProperty?.property}>
                      {properties.map((p) => (
                        <option key={p.property} value={p.property}>
                          {p.displayName} — {p.accountName} ({p.property.split("/")[1]})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn-secondary">Voir ses flux</button>
                </form>
                <form action={saveGa4Selection.bind(null, store.id)} className="space-y-3">
                  <input type="hidden" name="propertyId" value={activeProperty?.property ?? ""} />
                  <div>
                    <label className="label" htmlFor="streamName">Flux Web de {activeProperty?.displayName}</label>
                    <select className="input" id="streamName" name="streamName" defaultValue={conn.ga4StreamId ?? ""}>
                      {streams.length === 0 && <option value="">— Aucun flux Web —</option>}
                      {streams.map((s) => (
                        <option key={s.name} value={s.name}>
                          {s.displayName} ({s.measurementId}){s.defaultUri ? ` · ${s.defaultUri}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn" disabled={streams.length === 0}>Enregistrer</button>
                </form>
              </>
            )}
            <p className="text-sm text-zinc-600">
              Actuellement :{" "}
              {conn.ga4MeasurementId
                ? `${conn.ga4PropertyName} · tag ${conn.ga4MeasurementId} · envoi serveur ${conn.ga4ApiSecretEnc ? "prêt" : "indisponible"}`
                : "aucune balise GA4 installée"}
            </p>
            {conn.ga4MeasurementId && (
              <form action={saveGa4Selection.bind(null, store.id)}>
                <input type="hidden" name="propertyId" value="" />
                <button className="text-sm text-red-600 underline">Retirer la balise GA4</button>
              </form>
            )}
          </section>

          <section className="card space-y-4">
            <h2 className="text-lg font-semibold">Google Ads</h2>
            {!cfg?.adsEnabled ? (
              <p className="text-sm text-zinc-600">{ERRORS.ads_not_configured}</p>
            ) : !hasAds ? (
              <p className="text-sm text-zinc-600">Accès Google Ads non autorisé. Cliquez sur « Reconnecter ».</p>
            ) : tokenError ? (
              <p className="text-sm text-zinc-600">Liste indisponible : la connexion Google est en erreur (voir plus haut).</p>
            ) : adsError ? (
              <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{adsError}</p>
            ) : customers.length === 0 ? (
              <p className="text-sm text-zinc-600">Aucun compte Google Ads actif accessible avec ce compte Google.</p>
            ) : (
              <>
                <form method="get" className="flex items-end gap-2">
                  <input type="hidden" name="property" value={selectedProperty ?? ""} />
                  <div className="flex-1">
                    <label className="label" htmlFor="customer">Compte Google Ads</label>
                    <select className="input" id="customer" name="customer" defaultValue={activeCustomer?.id}>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.id.replace(/(\d{3})(\d{3})(\d+)/, "$1-$2-$3")}){c.currency ? ` · ${c.currency}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn-secondary">Voir ses conversions</button>
                </form>
                <form action={saveAdsSelection.bind(null, store.id)} className="space-y-3">
                  <input type="hidden" name="customerId" value={activeCustomer?.id ?? ""} />
                  <div>
                    <label className="label" htmlFor="conversionAction">Action de conversion « Achat » (site Web)</label>
                    <select
                      className="input"
                      id="conversionAction"
                      name="conversionAction"
                      defaultValue={conn.adsConversionAction ?? ""}
                    >
                      <option value="">— Aucune —</option>
                      {actions.map((a) => (
                        <option key={a.resourceName} value={a.resourceName} disabled={!a.sendTo}>
                          {a.name}
                          {a.category ? ` · ${a.category}` : ""}
                          {a.sendTo ? ` (${a.sendTo})` : " — pas de balise"}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-zinc-500">
                      Aucune action ? Dans Google Ads : Objectifs → Conversions → Nouvelle action → Site Web, catégorie
                      « Achat », configuration manuelle avec la balise Google.
                    </p>
                  </div>
                  <button className="btn" disabled={!activeCustomer}>Enregistrer</button>
                </form>
              </>
            )}
            <p className="text-sm text-zinc-600">
              Actuellement :{" "}
              {conn.adsCustomerId
                ? `${conn.adsCustomerName} · ${conn.adsConversionName ? `conversion « ${conn.adsConversionName} » (${conn.adsSendTo})` : "aucune conversion"}`
                : "aucun compte Google Ads"}
            </p>
            {conn.adsCustomerId && (
              <form action={saveAdsSelection.bind(null, store.id)}>
                <input type="hidden" name="customerId" value="" />
                <button className="text-sm text-red-600 underline">Retirer Google Ads</button>
              </form>
            )}
          </section>

          {(conn.ga4MeasurementId || conn.adsConversionAction) && (
            <section className="card space-y-4">
              <h2 className="text-lg font-semibold">Envoi côté serveur et tests</h2>
              <form action={saveGoogleSettings.bind(null, store.id)} className="space-y-3">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="ga4ServerEnabled" defaultChecked={conn.ga4ServerEnabled} />
                  Envoyer les achats à GA4 depuis le serveur (Measurement Protocol, recommandé)
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="adsEnhancedEnabled" defaultChecked={conn.adsEnhancedEnabled} />
                  Conversions améliorées Google Ads (e-mail et téléphone hachés, recommandé)
                </label>
                <button className="btn-secondary">Enregistrer</button>
              </form>
              {conn.ga4ApiSecretEnc && (
                <form action={sendGoogleTestEvent.bind(null, store.id)}>
                  <button className="btn-secondary">Valider un achat de test GA4</button>
                </form>
              )}
              {conn.adsConversionAction && (
                <p className="text-sm text-zinc-600">
                  Conversions améliorées en attente : {pending} · abandonnées : {failed}
                </p>
              )}
              <div>
                <h3 className="mb-2 text-sm font-semibold">Derniers envois serveur</h3>
                {logs.length === 0 ? (
                  <p className="text-sm text-zinc-500">Aucun pour l&apos;instant.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {logs.map((l) => (
                      <li key={l.id} className={l.ok ? "text-emerald-700" : "text-red-700"}>
                        {l.createdAt.toLocaleString("fr-FR")} · {l.channel === "ga4" ? "GA4" : "Google Ads"} ·{" "}
                        {l.eventName} · {l.ref} · {l.detail}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
