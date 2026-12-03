# FlexFood — API (Node.js)

API de paiement de la cantine ESATIC : **Node.js 20+ · Express · Prisma · PostgreSQL**.
Elle sert les trois applis Flutter (étudiant, agent, admin) et un WebSocket pour le solde en temps réel.

## Démarrer en local

**Option 1 — tout avec Docker** (depuis la racine du projet) :

```bash
docker compose up --build        # API sur http://localhost:80, base PostgreSQL incluse
docker compose exec backend node scripts/seed.js   # données de démonstration (facultatif)
```

**Option 2 — Node sur ta machine** (PostgreSQL nécessaire) :

```bash
cd backend
cp .env.example .env             # puis adapte DATABASE_URL
npm install
npm run db:migrate               # crée les tables
npm run db:seed                  # données de démonstration (facultatif)
npm run dev                      # redémarre tout seul à chaque modification
```

## Variables d'environnement

| Variable | Rôle | En production |
|---|---|---|
| `DATABASE_URL` | Connexion PostgreSQL | obligatoire |
| `JWT_SECRET` | Clé de signature des jetons | **obligatoire** |
| `ADMIN_LOGIN` / `ADMIN_PASSWORD` | Compte de l'appli admin | **obligatoires** |
| `PORT` | Port du serveur (8080 par défaut) | optionnel |
| `TZ` | Fuseau pour les créneaux repas (`Africa/Abidjan`) | optionnel |

Hors production, des valeurs de développement sont utilisées (avec un avertissement).
Quand `NODE_ENV=production` (c'est le cas dans l'image Docker), le serveur **refuse de démarrer** si un secret manque.

## Déployer (n'importe quel hébergeur)

Le `Dockerfile` suffit : il tourne sur un VPS, Render, Fly.io, etc.

1. Fournir une base PostgreSQL et définir `DATABASE_URL`, `JWT_SECRET`, `ADMIN_LOGIN`, `ADMIN_PASSWORD` dans l'environnement du conteneur.
2. Construire et lancer l'image du dossier `backend/` (port interne 8080).
3. Appliquer les migrations : `npx prisma migrate deploy` (une fois, et à chaque nouvelle migration).
   - Si la base existait déjà avant ces migrations, Prisma répond `P3005`. Marque d'abord la migration initiale comme déjà appliquée :
     `npx prisma migrate resolve --applied 20260509032231_init`, puis relance `migrate deploy`.
4. Mettre HTTPS devant l'API (proxy inverse comme Caddy ou Nginx, ou celui de l'hébergeur).
5. Lancer les applis avec l'adresse du serveur : `flutter run --dart-define=API_URL=https://ton-domaine`.

## Scripts d'administration

```bash
node scripts/ajouter-etudiant.js <matricule> <prenom> <nom> <pin> [role] [solde]
node scripts/ajouter-agent.js <code_secret> [matricule] [prenom] [nom] [poste]
node scripts/reset-code.js <nouveau_pin> <matricule> [matricule…]
```

## Tests

```bash
npm test     # nécessite une base PostgreSQL migrée (DATABASE_URL) ; ne touche qu'aux lignes « TEST-… »
```

## Routes

| Méthode | Route | Accès | Rôle |
|---|---|---|---|
| POST | `/auth/connexion` | public | Connexion étudiant (`matricule`, `code_secret`) |
| POST | `/auth/verifier-pin` | étudiant | Vérifier le code |
| PUT | `/auth/changer-code` | étudiant | Changer le code (`ancien_code`, `nouveau_code`) |
| GET | `/etudiants/moi` · `/favoris` · `/:matricule` | étudiant | Profil, favoris, recherche |
| GET | `/transactions` | étudiant | Historique |
| POST | `/transactions/transfert` | étudiant | Transfert (`matricule_destinataire`, `montant`) |
| POST | `/agent/connexion` | public | Connexion agent (`code_secret`) |
| POST | `/agent/repas` · `/agent/rechargement` | agent | Encaisser un repas, recharger |
| GET | `/agent/bilan` | agent | Repas et rechargements du jour |
| POST | `/admin/connexion` | public | Connexion admin |
| GET | `/admin/etudiants` · `/transactions` · `/agents` | admin | Listes |
| WS | `/ws` | étudiant | Envoyer `{"token": "…"}` ; reçoit `maj_solde` |
| GET | `/health` | public | Vérification de santé |

Les montants sont en FCFA, multiples de 100. Les erreurs ont la forme `{"erreur": "message"}`.

## Sécurité

- Les secrets viennent de l'environnement, jamais du code ni de Git (`.env` est ignoré).
- Débits atomiques en base : le solde ne peut pas passer sous zéro, même avec des requêtes simultanées.
- 5 codes faux de suite bloquent la connexion pendant 15 min (10 pour agent/admin), par matricule ou par IP.
- Le limiteur est en mémoire : il se remet à zéro au redémarrage et n'est pas partagé entre plusieurs instances.
