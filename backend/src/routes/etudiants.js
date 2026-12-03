import { Router } from 'express';
import { ErreurHttp } from '../erreurs.js';
import * as etudiants from '../services/etudiants.js';

export const routesEtudiants = Router();

// L'ordre compte : /favoris et /moi doivent être déclarés avant /:matricule.
routesEtudiants.get('/favoris', async (req, res) => {
  res.json(await etudiants.obtenirFavoris(req.etudiantId));
});

routesEtudiants.get('/moi', async (req, res) => {
  const profil = await etudiants.obtenirProfil(req.etudiantId);
  if (!profil) throw new ErreurHttp(404, 'Étudiant introuvable');
  res.json(profil);
});

routesEtudiants.get('/:matricule', async (req, res) => {
  const resultat = await etudiants.chercherParMatricule(req.params.matricule);
  if (!resultat) throw new ErreurHttp(404, 'Étudiant introuvable');
  res.json(resultat);
});
