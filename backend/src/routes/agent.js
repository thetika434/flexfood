import { Router } from 'express';
import { ErreurHttp } from '../erreurs.js';
import { Limiteur } from '../limiteur.js';
import { texte, validerMontant } from '../validation.js';
import { exigerAgent } from '../middlewares/auth.js';
import * as agent from '../services/agent.js';

const limiteur = new Limiteur(10);

// Connexion publique (le reste est protégé par exigerAgent).
export const routesAgentPubliques = Router();

routesAgentPubliques.post('/connexion', async (req, res) => {
  const codeSecret = texte(req.body?.code_secret);
  if (!codeSecret) throw new ErreurHttp(400, 'code_secret requis');
  if (limiteur.bloque(req.ip)) {
    throw new ErreurHttp(429, 'Trop de tentatives, réessayez dans quelques minutes');
  }

  const resultat = await agent.connexion(codeSecret);
  if (!resultat) {
    limiteur.echec(req.ip);
    throw new ErreurHttp(401, 'Code secret incorrect');
  }
  limiteur.reussite(req.ip);
  res.json(resultat);
});

export const routesAgent = Router();
routesAgent.use(exigerAgent);

routesAgent.post('/repas', async (req, res) => {
  const codeQr = texte(req.body?.code_qr);
  if (!codeQr) throw new ErreurHttp(400, 'code_qr requis');
  res.json(await agent.effectuerRepas(codeQr));
});

routesAgent.post('/rechargement', async (req, res) => {
  const matricule = texte(req.body?.matricule);
  const montant = req.body?.montant;
  if (!matricule || montant == null) throw new ErreurHttp(400, 'matricule et montant requis');
  validerMontant(montant);
  res.json(await agent.effectuerRechargement(matricule, montant));
});

routesAgent.get('/bilan', async (_req, res) => {
  res.json(await agent.obtenirBilan());
});
