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
