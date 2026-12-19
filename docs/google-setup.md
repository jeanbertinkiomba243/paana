# Configurer Google pour PAANA (Google Ads + Google Analytics 4)

PAANA utilise **un seul client OAuth Google** (celui de la plateforme). Chaque marchand se connecte
avec **son propre** compte Google via ce client, puis choisit **sa** propriété GA4 (flux Web, tag
`G-…`) et **son** compte Google Ads (action de conversion « Achat », tag `AW-…/…`). Le refresh token
de chaque boutique est chiffré en base (AES-256-GCM, même clé que Meta : `TOKEN_ENCRYPTION_KEY`).
Une boutique n'utilise jamais la configuration d'une autre : chaque lecture passe par son `storeId`,
et les choix du marchand sont revérifiés côté serveur avec **son** token.

Tant que `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` sont vides, la page « Google » d'une boutique
affiche un avertissement et rien n'est envoyé à Google.

## 1. Créer le projet Google Cloud

1. Aller sur https://console.cloud.google.com, créer un projet (ex. « PAANA »).
2. **API et services → Bibliothèque**, activer :
   - **Google Analytics Admin API** (lister les propriétés, créer le secret Measurement Protocol) ;
   - **Google Ads API** (lister les comptes et conversions, envoyer les conversions améliorées).

## 2. Écran de consentement (Google Auth Platform)

**Google Auth Platform** (ex-« Écran de consentement OAuth ») :

- **Branding** : nom « PAANA », e-mail d'assistance, logo, domaine de l'app, liens vers la page
  d'accueil, la politique de confidentialité et les conditions d'utilisation.
- **Audience** : type **Externe**. En mode **Test**, ajouter les comptes Google autorisés
  (100 maximum) dans « Utilisateurs test ».
- **Accès aux données** : ajouter les champs d'application
  - `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`
  - `https://www.googleapis.com/auth/analytics.edit`
  - `https://www.googleapis.com/auth/adwords`

> ⚠️ En mode **Test**, Google fait expirer les refresh tokens au bout de **7 jours** : les marchands
> testeurs devront cliquer sur « Reconnecter ». Pour la production, il faut **publier l'app** et
> passer la **validation des champs d'application sensibles** (`analytics.edit`, `adwords`) :
> vidéo de démonstration du parcours de connexion, politique de confidentialité en ligne, domaine
> vérifié dans la Search Console. Compter quelques jours à quelques semaines.

## 3. Créer le client OAuth

**Google Auth Platform → Clients → Créer un client** :

- Type : **Application Web**.
- **URI de redirection autorisés** : `${APP_URL}/api/google/callback`
  (ex. `http://localhost:3000/api/google/callback` en local, `https://votre-domaine/api/google/callback` en prod).

Copier dans `.env` :

| Variable | Où la trouver |
|---|---|
| `GOOGLE_CLIENT_ID` | « ID client » (`…apps.googleusercontent.com`) |
| `GOOGLE_CLIENT_SECRET` | « Code secret du client ». À garder secret, jamais dans le code. |

À ce stade **Google Analytics fonctionne** pour toutes les boutiques.

## 4. Accès Google Ads API

Depuis septembre 2026, l'accès à l'API Google Ads est rattaché **au projet Google Cloud** (celui du
client OAuth) et non plus à un developer token du Centre API.

1. Activer la Google Ads API (étape 1) donne l'accès **Test** (comptes de test uniquement).
2. Ouvrir https://console.cloud.google.com/google/ads-apis/overview → **Upgrade access level** →
   demander l'accès **Explorer** (comptes réels, 2 880 opérations/jour : largement suffisant pour
   démarrer). La validation est en général automatique.
3. Plus tard, si le volume l'exige : **Basic** (15 000 opérations/jour, nécessite la vérification
   de la marque du projet), puis **Standard** (illimité, audit manuel).
4. Une fois l'accès accordé, mettre `GOOGLE_ADS_ENABLED="true"`.

`GOOGLE_ADS_DEVELOPER_TOKEN` est facultatif (ancien modèle) ; s'il est rempli, PAANA l'envoie dans
l'en-tête `developer-token`. `GOOGLE_ADS_API_VERSION` vaut `v26` par défaut (Google retire chaque
version environ un an après sa sortie : la mettre à jour régulièrement).

## 5. Tâche planifiée des conversions améliorées

Les conversions améliorées Google Ads complètent, par numéro de commande, la conversion déjà
enregistrée par le tag. Elles partent donc **quelques minutes après** la commande, via
`/api/cron/google-ads` (commandes de plus de 5 minutes et de moins de 24 h, 6 essais maximum).

- Définir `CRON_SECRET` (chaîne aléatoire longue).
- Appeler l'URL toutes les 5 à 15 minutes avec l'en-tête `Authorization: Bearer <CRON_SECRET>` :
  - **Vercel** : ajouter dans `vercel.json`
    `{"crons":[{"path":"/api/cron/google-ads","schedule":"*/10 * * * *"}]}` (Vercel envoie
    automatiquement `CRON_SECRET` dans cet en-tête) ;
  - **serveur classique** : `*/10 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://votre-domaine/api/cron/google-ads`.

## 6. Ce que fait chaque marchand

1. Boutique → **Google** → **Connecter Google** → choisir son compte et accepter les accès.
2. **Google Analytics 4** : choisir la propriété puis le flux Web → Enregistrer. PAANA installe le
   tag `G-…` et crée (ou réutilise) un secret Measurement Protocol nommé « PAANA » sur ce flux
   (il faut le rôle **Éditeur** sur la propriété ; sinon seul le suivi navigateur est actif).
   Conseil : dans GA4, flux Web → **Mesure améliorée** → Pages vues → Paramètres avancés, décocher
   « Changements de page basés sur les événements de l'historique du navigateur » (PAANA envoie
   déjà chaque `page_view`, cela évite les doublons).
3. **Google Ads** : choisir le compte (les comptes clients d'un compte administrateur apparaissent
   aussi), puis l'action de conversion « Achat ». S'il n'y en a pas : Google Ads → **Objectifs →
   Conversions → Nouvelle action de conversion → Site Web**, catégorie **Achat**, configuration
   manuelle avec la balise Google, valeur « différente pour chaque conversion ».
4. Pour les **conversions améliorées** : dans Google Ads, **Objectifs → Paramètres → Conversions
   améliorées pour le Web**, activer, accepter les conditions relatives aux données client, et
   choisir la méthode **API Google Ads**.
5. Bouton **Valider un achat de test GA4** : envoie un achat fictif au serveur de validation GA4
   (rien n'est enregistré) et affiche le résultat dans « Derniers envois serveur ».

## Comment marche le suivi

| Événement PAANA | GA4 (navigateur, `send_to` = tag de la boutique) | GA4 côté serveur | Google Ads |
|---|---|---|---|
| Chaque page | `page_view` | — | visite (tag `AW-…`, remarketing) |
| Page produit | `view_item` | — | — |
| Ajout au panier | `add_to_cart` | — | — |
| Page commande | `begin_checkout` | — | — |
| Commande validée | — (sauf si l'envoi serveur est indisponible) | `purchase` (Measurement Protocol) à la création de la commande | `conversion` (tag, page de remerciement) + conversion améliorée (API, quelques minutes après) |

- `transaction_id` = identifiant de commande partout : GA4 et Google Ads ne comptent qu'un achat
  même si la page de remerciement est rechargée.
- Le **purchase** GA4 serveur reprend le `client_id` (cookie `_ga`) et le `session_id`
  (cookie `_ga_<ID>`) du visiteur : il est attribué à la bonne session et à la bonne source.
- Montants relus en base, jamais fournis par le navigateur.
- E-mail et téléphone normalisés (minuscules, points retirés pour Gmail, format E.164) puis hachés
  en SHA-256 avant l'envoi (conversions améliorées, données fournies par l'utilisateur GA4).
- Le `gclid` (cookie `_gcl_aw` ou paramètre d'URL) est gardé sur la commande et joint à la
  conversion améliorée.
- Les 10 derniers envois serveur sont visibles sur la page Google de la boutique.

## Limites actuelles

- **Consentement** : PAANA n'a pas encore de bandeau cookies. Pour des visiteurs de l'Espace
  économique européen, il faudra ajouter le mode Consentement v2 de Google avant de lancer des
  campagnes ciblant ces pays.
- Pas d'envoi serveur pour `page_view` / `view_item` / `add_to_cart` / `begin_checkout` :
  GA4 ne déduplique pas ces événements entre navigateur et Measurement Protocol.
