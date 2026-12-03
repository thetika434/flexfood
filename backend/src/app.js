import express from 'express';
import cors from 'cors';
import { ErreurHttp } from './erreurs.js';
import { exigerEtudiant } from './middlewares/auth.js';
import { routesAuth } from './routes/auth.js';
import { routesEtudiants } from './routes/etudiants.js';
import { routesTransactions } from './routes/transactions.js';
import { routesAgent, routesAgentPubliques } from './routes/agent.js';
import { routesAdmin, routesAdminPubliques } from './routes/admin.js';

export function creerApp() {
  const app = express();
  app.set('trust proxy', 1); // derrière le proxy Railway : vraie IP du client
  app.disable('x-powered-by');

  app.use(cors()); // jetons dans l'en-tête Authorization (pas de cookies) : '*' sans risque de CSRF
  app.use(express.json({ limit: '100kb' }));

  app.use((req, res, next) => {
    const debut = Date.now();
    res.on('finish', () => console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - debut}ms`));
    next();
  });

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.use('/auth', routesAuth);
  app.use('/etudiants', exigerEtudiant, routesEtudiants);
  app.use('/transactions', exigerEtudiant, routesTransactions);

  app.use('/agent', routesAgentPubliques); // POST /agent/connexion
  app.use('/agent', routesAgent);

  app.use('/admin', routesAdminPubliques); // POST /admin/connexion
  app.use('/admin', routesAdmin);

  app.use((_req, _res, next) => next(new ErreurHttp(404, 'Route introuvable')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof ErreurHttp) return res.status(err.statut).json({ erreur: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ erreur: 'JSON invalide' });
    if (err.type === 'entity.too.large') return res.status(413).json({ erreur: 'Requête trop volumineuse' });
    console.error(err);
    res.status(500).json({ erreur: 'Erreur interne du serveur' });
  });

  return app;
}
