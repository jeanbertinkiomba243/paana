// Lecture centralisée des variables d'environnement.
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variable d'environnement manquante : ${name} (voir .env.example)`);
  return v;
}

export const env = {
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get appUrl() {
    return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  },
  get sessionSecret() {
    return required("SESSION_SECRET");
  },
  get tokenEncryptionKey() {
    return required("TOKEN_ENCRYPTION_KEY");
  },
  get metaGraphVersion() {
    return process.env.META_GRAPH_VERSION || "v26.0";
  },
};

/** Config de l'app Meta, ou null si META_APP_ID / META_APP_SECRET ne sont pas encore remplis. */
export function metaAppConfig() {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) return null;
  return {
    appId,
    appSecret,
    loginConfigId: process.env.META_LOGIN_CONFIG_ID || undefined,
    graphVersion: env.metaGraphVersion,
    redirectUri: `${env.appUrl}/api/meta/callback`,
  };
}
export type MetaAppConfig = NonNullable<ReturnType<typeof metaAppConfig>>;

/**
 * Config du client OAuth Google de PAANA, ou null tant que GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET
 * ne sont pas remplis. Google Ads ne s'active qu'avec GOOGLE_ADS_ENABLED=true, une fois l'accès
 * « Explorer » (ou plus) accordé au projet Google Cloud ; sinon seul GA4 marche.
 */
export function googleAppConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    redirectUri: `${env.appUrl}/api/google/callback`,
    adsEnabled: process.env.GOOGLE_ADS_ENABLED === "true" || Boolean(process.env.GOOGLE_ADS_DEVELOPER_TOKEN),
    // Ancien modèle (centre API) : facultatif, Google rattache désormais l'accès au projet Cloud.
    adsDeveloperToken: process.env.GOOGLE_ADS_DEVELOPER_TOKEN || undefined,
    adsApiVersion: process.env.GOOGLE_ADS_API_VERSION || "v26",
  };
}
export type GoogleAppConfig = NonNullable<ReturnType<typeof googleAppConfig>>;
