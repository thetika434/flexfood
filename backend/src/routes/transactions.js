import { Router } from 'express';
import { ErreurHttp } from '../erreurs.js';
import { texte, validerMontant } from '../validation.js';
import * as transactions from '../services/transactions.js';

export const routesTransactions = Router();

routesTransactions.get('/', async (req, res) => {
  res.json(await transactions.obtenirHistorique(req.etudiantId));
});

routesTransactions.post('/transfert', async (req, res) => {
  const matricule = texte(req.body?.matricule_destinataire);
  const montant = req.body?.montant;
  if (!matricule || !Number.isInteger(montant) || montant <= 0) {
    throw new ErreurHttp(400, 'matricule_destinataire et montant requis');
  }
  validerMontant(montant);
  res.json(await transactions.effectuerTransfert(req.etudiantId, matricule, montant));
});
