import { Router } from 'express';
import { ErreurHttp } from '../erreurs.js';
import { exigerEtudiant } from '../middlewares/auth.js';
import { Limiteur } from '../limiteur.js';
import { texte } from '../validation.js';
import * as auth from '../services/auth.js';

export const routesAuth = Router();
const limiteur = new Limiteur();
const TROP = 'Trop de tentatives, réessayez dans quelques minutes';

routesAuth.post('/connexion', async (req, res) => {
  const matricule = texte(req.body?.matricule);
  const codeSecret = texte(req.body?.code_secret);
  if (!matricule || !codeSecret) throw new ErreurHttp(400, 'matricule et code_secret requis');

  const cle = `${req.ip}|${matricule}`;
  if (limiteur.bloque(cle)) throw new ErreurHttp(429, TROP);

  const resultat = await auth.connexion(matricule, codeSecret);
  if (!resultat) {
    limiteur.echec(cle);
    throw new ErreurHttp(401, 'Matricule ou code secret incorrect');
  }
  limiteur.reussite(cle);
  res.json(resultat);
});

routesAuth.post('/verifier-pin', exigerEtudiant, async (req, res) => {
  const codeSecret = texte(req.body?.code_secret);
  if (!codeSecret) throw new ErreurHttp(400, 'code_secret requis');

  const cle = `pin|${req.etudiantId}`;
  if (limiteur.bloque(cle)) throw new ErreurHttp(429, TROP);

  const valide = await auth.verifierPin(req.etudiantId, codeSecret);
  if (valide) limiteur.reussite(cle);
  else limiteur.echec(cle);
  res.json({ valide });
});

routesAuth.put('/changer-code', exigerEtudiant, async (req, res) => {
  const ancienCode = texte(req.body?.ancien_code);
  const nouveauCode = texte(req.body?.nouveau_code);
  if (!ancienCode || !nouveauCode) throw new ErreurHttp(400, 'ancien_code et nouveau_code requis');
  if (!/^\d{4}$/.test(nouveauCode)) throw new ErreurHttp(400, 'Le nouveau code doit contenir 4 chiffres');

  const cle = `pin|${req.etudiantId}`;
  if (limiteur.bloque(cle)) throw new ErreurHttp(429, TROP);

  if (!(await auth.changerCode(req.etudiantId, ancienCode, nouveauCode))) {
    limiteur.echec(cle);
    throw new ErreurHttp(401, 'Ancien code incorrect');
  }
  limiteur.reussite(cle);
  res.json({ succes: true });
});
