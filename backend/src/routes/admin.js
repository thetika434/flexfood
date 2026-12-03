import { Router } from 'express';
import { config } from '../config.js';
import { ErreurHttp } from '../erreurs.js';
import { prisma } from '../db.js';
import { signer } from '../jetons.js';
import { Limiteur } from '../limiteur.js';
import { egalSecurise, exigerAdmin } from '../middlewares/auth.js';

const limiteur = new Limiteur(10);

export const routesAdminPubliques = Router();

routesAdminPubliques.post('/connexion', (req, res) => {
  if (limiteur.bloque(req.ip)) {
    throw new ErreurHttp(429, 'Trop de tentatives, réessayez dans quelques minutes');
  }
  const { login, mot_de_passe: mdp } = req.body ?? {};
  // Les deux comparaisons sont toujours évaluées (pas de fuite sur lequel est faux).
  const loginOk = egalSecurise(login ?? '', config.adminLogin);
  const mdpOk = egalSecurise(mdp ?? '', config.adminPassword);
  if (!(loginOk && mdpOk)) {
    limiteur.echec(req.ip);
    throw new ErreurHttp(401, 'Identifiants incorrects');
  }
  limiteur.reussite(req.ip);
  res.json({ token: signer({ role: 'admin' }, config.dureeTokenAdmin) });
});

export const routesAdmin = Router();
routesAdmin.use(exigerAdmin);

routesAdmin.get('/etudiants', async (_req, res) => {
  const liste = await prisma.etudiant.findMany({ orderBy: { matricule: 'asc' } });
  res.json(
    liste.map((e) => ({
      matricule: e.matricule,
      nom: e.nom,
      prenom: e.prenom,
      solde: e.solde,
      codeQr: e.codeQr,
    })),
  );
});

routesAdmin.get('/transactions', async (_req, res) => {
  const liste = await prisma.transaction.findMany({
    orderBy: { dateHeure: 'desc' },
    include: { etudiant: true },
  });
  res.json(
    liste.map((t) => ({
      id: t.id,
      type: t.type,
      montant: t.montant,
      dateHeure: t.dateHeure.toISOString(),
      service: t.service,
      autrePartiMatricule: t.autrePartiMatricule,
      etudiant: { matricule: t.etudiant.matricule, nom: t.etudiant.nom, prenom: t.etudiant.prenom },
    })),
  );
});

routesAdmin.get('/agents', async (_req, res) => {
  const liste = await prisma.agent.findMany();
  res.json(liste.map((a) => ({ nom: a.nom, prenom: a.prenom, poste: a.poste })));
});
