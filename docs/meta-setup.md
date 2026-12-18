# Configurer l'app Meta de PAANA

PAANA utilise **une seule app Meta** (celle de la plateforme). Chaque marchand se connecte
avec **son propre** compte Facebook via cette app, puis choisit **son** compte publicitaire et
**son** pixel. Le token de chaque boutique est chiffré en base (AES-256-GCM).

Tant que `META_APP_ID` et `META_APP_SECRET` sont vides, la page « Meta » d'une boutique affiche
un avertissement et le bouton « Connecter Facebook » ne fait rien de risqué.

## 1. Créer l'app (developers.facebook.com)

1. Finir l'inscription développeur sur https://developers.facebook.com (le blocage « appareil
   inhabituel » se lève en général après quelques jours d'utilisation normale du même appareil).
2. **Mes apps → Créer une app**, type **Business**, rattachée au portefeuille Business qui
   portera la plateforme PAANA.
3. Ajouter le produit **Facebook Login for Business** et le cas d'usage **Marketing API**
   (Conversions API + gestion des publicités).

## 2. Remplir les variables

Dans **Paramètres de l'app → Général** :

| Variable | Où la trouver |
|---|---|
| `META_APP_ID` | « ID de l'app » |
| `META_APP_SECRET` | « Clé secrète » (cliquer sur Afficher). À garder secrète, jamais dans le code. |

Puis dans **Facebook Login for Business → Paramètres** :

- **URI de redirection OAuth valides** : `${APP_URL}/api/meta/callback`
  (ex. `http://localhost:3000/api/meta/callback` en local, `https://votre-domaine/api/meta/callback` en prod).

## 3. Créer une configuration Login for Business (recommandé)

**Facebook Login for Business → Configurations → Créer** :

- Type de token : **Token d'accès d'utilisateur système** (n'expire pas, idéal pour la Conversions API)
  ou **Token d'accès utilisateur** (PAANA l'échange alors contre un token de ~60 jours).
- Actifs : **Comptes publicitaires** et **Pixels / jeux de données**.
- Permissions : `ads_management`, `ads_read`, `business_management`.

Copier l'ID de la configuration dans `META_LOGIN_CONFIG_ID`. Sans cette variable, PAANA
demande ces permissions via le paramètre `scope` classique.

## 4. Passer en production

- En mode **Développement**, seuls les admins / testeurs de l'app peuvent se connecter
  (parfait pour tester avec le pixel PAANA `1728902694528494` et le compte pub `bn`).
- Pour que **n'importe quel marchand** se connecte : vérification de l'entreprise, puis
  **Examen de l'app** avec accès avancé à `ads_management`, `ads_read` et `business_management`,
  puis passage de l'app en mode **Live**.

## 5. Tester

1. `npm run dev`, créer un compte, une boutique et un produit.
2. Boutique → **Meta** → **Connecter Facebook** → choisir le compte pub et le pixel → Enregistrer.
3. Dans le Gestionnaire d'événements, onglet **Tester les événements**, copier le code de test
   et le coller dans PAANA (champ « Code de test »).
4. Parcourir la boutique : chaque événement doit apparaître deux fois (Navigateur + Serveur)
   et être marqué **dédupliqué**.
5. Vider le code de test une fois les vérifications terminées.

## Comment marche le suivi

| Événement | Navigateur (pixel) | Serveur (Conversions API) | event_id |
|---|---|---|---|
| PageView | chaque page de la boutique | via `/api/track` | aléatoire, identique des deux côtés |
| ViewContent | page produit | via `/api/track` | idem |
| AddToCart | clic « Ajouter au panier » | via `/api/track` | idem |
| InitiateCheckout | page commande | via `/api/track` | idem |
| Purchase | page de remerciement | envoyé à la création de la commande | `purchase.<id commande>` |

- Le **Purchase** n'est jamais accepté depuis le navigateur : le montant est relu en base.
- Les données client (e-mail, téléphone, nom, ville) sont normalisées puis hachées en SHA-256.
- `fbp` / `fbc` sont lus dans les cookies ; `fbc` est créé à partir de `fbclid` si besoin.
- Chaque appel Graph envoie `appsecret_proof`.
- Les 10 derniers envois serveur sont visibles sur la page Meta de la boutique.
