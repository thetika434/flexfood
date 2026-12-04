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

## Déployer en production (Docker + HTTPS)

Fichiers à la racine du dépôt : `docker-compose.prod.yml` (Caddy + API + PostgreSQL) et `Caddyfile`.
Seul Caddy est exposé (ports 80/443) ; il obtient et renouvelle le certificat HTTPS tout seul.

Sur un serveur Ubuntu avec Docker installé, un nom de domaine qui pointe vers lui, ports 80 et 443 ouverts :

```bash
git clone https://github.com/thetika434/flexfood.git && cd flexfood
cp .env.prod.example .env && chmod 600 .env      # puis remplis-le (openssl rand -hex 32 pour les secrets)
docker compose -f docker-compose.prod.yml up -d --build
```

Remplir la base (les migrations sont appliquées automatiquement au démarrage) :

```bash
C="docker compose -f docker-compose.prod.yml"
$C exec -T backend node scripts/importer-etudiants.js - < etudiants.csv   # CSV : Matricule,Nom,Prénoms
$C exec backend node scripts/ajouter-agent.js <code_secret>
```

Mettre à jour après un `git push` : `git pull && docker compose -f docker-compose.prod.yml up -d --build`
(les données sont conservées dans le volume `postgres_data`).

Compiler les applis pour ce serveur : `flutter build apk --release --dart-define=API_URL=https://ton-domaine`.

Si la base existait déjà avant les migrations Prisma (erreur `P3005`) :
`npx prisma migrate resolve --applied 20260509032231_init`, puis relancer.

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
