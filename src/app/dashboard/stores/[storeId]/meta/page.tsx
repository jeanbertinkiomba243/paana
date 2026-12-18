import {
  disconnectMeta,
  saveMetaSelection,
  saveMetaSettings,
  sendMetaTestEvent,
} from "@/app/actions/meta";
import { requireOwnedStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { metaAppConfig } from "@/lib/env";
import { listAdAccounts, listPixels, type AdAccount, type AdsPixel } from "@/lib/meta/graph";
import { decryptStoreToken } from "@/lib/meta/service";

const ERRORS: Record<string, string> = {
  app_not_configured:
    "L'app Meta de PAANA n'est pas encore configurée (META_APP_ID / META_APP_SECRET). Voir docs/meta-setup.md.",
  invalid_state: "La connexion a expiré ou n'a pas pu être vérifiée. Réessayez.",
  denied: "Connexion annulée sur Facebook.",
  token_exchange: "Facebook a refusé la connexion. Réessayez dans quelques minutes.",
  bad_selection: "Ce compte publicitaire ou ce pixel n'est pas accessible avec votre compte Facebook.",
};

export default async function MetaPage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { store } = await requireOwnedStore((await params).storeId);
  const sp = await searchParams;
  const cfg = metaAppConfig();
  const conn = await db.metaConnection.findUnique({ where: { storeId: store.id } });
  const connectUrl = `/api/meta/connect?storeId=${store.id}`;

  let accounts: AdAccount[] = [];
  let pixels: AdsPixel[] = [];
  let graphError: string | null = null;
  const selectedAccount = sp.account ?? conn?.adAccountId ?? undefined;
  if (cfg && conn) {
    const opts = { version: cfg.graphVersion, appSecret: cfg.appSecret };
    try {
      const token = decryptStoreToken(conn.accessTokenEnc);
      accounts = await listAdAccounts(token, opts);
      const account = accounts.find((a) => a.id === selectedAccount) ?? accounts[0];
      if (account) pixels = await listPixels(account.id, token, opts);
    } catch (err) {
      graphError = err instanceof Error ? err.message : String(err);
    }
  }
  const activeAccount = accounts.find((a) => a.id === selectedAccount) ?? accounts[0];
  const logs = conn
    ? await db.metaEventLog.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: 10 })
    : [];

  return (
    <div className="space-y-6">
      {sp.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{ERRORS[sp.error] ?? sp.error}</p>}
      {sp.connected && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">Compte Facebook connecté.</p>}
      {sp.saved && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">Pixel enregistré.</p>}
      {!cfg && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{ERRORS.app_not_configured}</p>}

      {!conn ? (
        <section className="card space-y-3">
          <h2 className="text-lg font-semibold">Connecter Meta à {store.name}</h2>
          <p className="text-sm text-zinc-600">
            Connectez votre compte Facebook pour choisir votre compte publicitaire et votre pixel. PAANA installera
            le pixel sur votre boutique et enverra aussi les événements côté serveur (Conversions API) pour un suivi
            plus fiable des ventes.
          </p>
          <a href={connectUrl} className="btn-fb" aria-disabled={!cfg}>
            Connecter Facebook
          </a>
        </section>
      ) : (
        <>
          <section className="card space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Compte Facebook : {conn.fbUserName}</h2>
              <div className="flex gap-2">
                <a href={connectUrl} className="btn-secondary">Reconnecter</a>
                <form action={disconnectMeta.bind(null, store.id)}>
                  <button className="btn-secondary text-red-600">Déconnecter</button>
                </form>
              </div>
            </div>
            <p className="text-sm text-zinc-600">
              Token {conn.tokenExpiresAt ? `valable jusqu'au ${conn.tokenExpiresAt.toLocaleDateString("fr-FR")}` : "sans expiration"}
              {" · "}Permissions : {conn.grantedScopes || "—"}
            </p>
            {(conn.lastError || graphError) && (
              <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {graphError ?? conn.lastError} — cliquez sur « Reconnecter ».
              </p>
            )}
          </section>

          <section className="card space-y-4">
            <h2 className="text-lg font-semibold">Compte publicitaire et pixel</h2>
            {accounts.length === 0 && !graphError ? (
              <p className="text-sm text-zinc-600">
                Aucun compte publicitaire accessible. Vérifiez que vous l&apos;avez bien autorisé lors de la connexion.
              </p>
            ) : (
              <>
                {/* Choisir le compte recharge la liste des pixels de ce compte */}
                <form method="get" className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="label" htmlFor="account">Compte publicitaire</label>
                    <select className="input" id="account" name="account" defaultValue={activeAccount?.id}>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.account_id}){a.account_status !== 1 ? " — inactif" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn-secondary">Voir ses pixels</button>
                </form>
                <form action={saveMetaSelection.bind(null, store.id)} className="space-y-3">
                  <input type="hidden" name="adAccountId" value={activeAccount?.id ?? ""} />
                  <div>
                    <label className="label" htmlFor="pixelId">Pixel (jeu de données) de {activeAccount?.name}</label>
                    <select className="input" id="pixelId" name="pixelId" defaultValue={conn.pixelId ?? ""}>
                      <option value="">— Aucun —</option>
                      {pixels.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.id})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn" disabled={!activeAccount}>Enregistrer</button>
                </form>
              </>
            )}
            <p className="text-sm text-zinc-600">
              Actuellement : {conn.adAccountName ?? "aucun compte"} ·{" "}
              {conn.pixelId ? `pixel ${conn.pixelName} (${conn.pixelId})` : "aucun pixel installé"}
            </p>
          </section>

          {conn.pixelId && (
            <section className="card space-y-4">
              <h2 className="text-lg font-semibold">Conversions API et tests</h2>
              <form action={saveMetaSettings.bind(null, store.id)} className="space-y-3">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="capiEnabled" defaultChecked={conn.capiEnabled} />
                  Envoyer aussi les événements depuis le serveur (recommandé)
                </label>
                <div>
                  <label className="label" htmlFor="testEventCode">
                    Code de test (Gestionnaire d&apos;événements → Tester les événements)
                  </label>
                  <input
                    className="input"
                    id="testEventCode"
                    name="testEventCode"
                    placeholder="TEST12345"
                    defaultValue={conn.testEventCode ?? ""}
                  />
                  <p className="mt-1 text-xs text-zinc-500">Laissez vide en production.</p>
                </div>
                <button className="btn-secondary">Enregistrer</button>
              </form>
              <form action={sendMetaTestEvent.bind(null, store.id)}>
                <button className="btn-secondary">Envoyer un événement de test</button>
              </form>
              <div>
                <h3 className="mb-2 text-sm font-semibold">Derniers événements serveur</h3>
                {logs.length === 0 ? (
                  <p className="text-sm text-zinc-500">Aucun pour l&apos;instant.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {logs.map((l) => (
                      <li key={l.id} className={l.ok ? "text-emerald-700" : "text-red-700"}>
                        {l.createdAt.toLocaleString("fr-FR")} · {l.eventName} · {l.eventId} · {l.detail}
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
