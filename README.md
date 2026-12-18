# PAANA

Plateforme e-commerce multi-boutiques : chaque marchand crée sa boutique, ajoute ses produits,
reçoit ses commandes et connecte **son propre** compte Meta (pixel + compte publicitaire) pour
ses publicités Facebook / Instagram. Google Ads suivra le même modèle.

## Stack

- **Next.js 16 (App Router) + TypeScript** : vitrine rendue côté serveur (rapide, bon SEO,
  pixel dans le HTML) et tableau de bord marchand dans la même app, avec Server Actions.
- **PostgreSQL + Prisma 7** : données relationnelles (boutiques → produits → commandes),
  migrations versionnées, isolation par `storeId`.
- **Tailwind CSS 4**, **Zod** pour valider toutes les entrées, **Vitest** pour les tests.
- Pas de SDK Meta : un petit client Graph API (`src/lib/meta`) facile à auditer.

## Démarrer

```bash
npm install
cp .env.example .env          # puis remplir SESSION_SECRET et TOKEN_ENCRYPTION_KEY
npx prisma migrate dev        # crée les tables
npm run dev                   # http://localhost:3000
npm test                      # tests unitaires
```

Configurer l'app Meta : voir [docs/meta-setup.md](docs/meta-setup.md).

## Organisation

```
prisma/schema.prisma              modèle de données
src/app/dashboard/…               espace marchand (boutiques, produits, commandes, Meta)
src/app/s/[slug]/…                vitrine publique d'une boutique
src/app/api/meta/connect|callback OAuth Facebook Login for Business
src/app/api/track                 relais Conversions API des événements navigateur
src/lib/meta/                     Graph API, OAuth, Conversions API
src/lib/crypto.ts                 chiffrement des tokens, state OAuth signé
```
