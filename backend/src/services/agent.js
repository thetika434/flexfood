import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { ErreurHttp, etudiantIntrouvable, soldeInsuffisant } from '../erreurs.js';
import { signer } from '../jetons.js';
import { notifierSolde } from '../ws.js';

// Créneaux repas (minutes depuis minuit) et prix en FCFA.
const CRENEAUX = [
  { nom: 'petit_dejeuner', debut: 5 * 60, fin: 8 * 60, montant: 100 },
  { nom: 'dejeuner', debut: 11 * 60 + 30, fin: 14 * 60, montant: 200 },
  { nom: 'diner', debut: 17 * 60 + 30, fin: 20 * 60, montant: 200 },
];
const PRIX_PAR_DEFAUT = 200;

function creneauActif(date = new Date()) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return CRENEAUX.find((c) => minutes >= c.debut && minutes < c.fin) ?? null;
}

function serviceParHeure(date = new Date()) {
  const h = date.getHours();
  if (h < 11) return 'petit_dejeuner';
  if (h < 17) return 'dejeuner';
  return 'diner';
}

export async function connexion(codeSecret) {
  const agents = await prisma.agent.findMany();
  for (const agent of agents) {
    if (await bcrypt.compare(codeSecret, agent.codeSecret)) {
      return {
        token: signer({ role: 'agent' }, config.dureeTokenAgent),
        agent: { nom: agent.nom, prenom: agent.prenom, poste: agent.poste },
      };
    }
  }
  return null;
}

// Débit atomique + écriture de la transaction.
export async function effectuerRepas(codeQr) {
  // Format attendu : FLEXFOOD-<matricule>-<suffixe>
  if (!/^FLEXFOOD-.+-[^-]+$/.test(codeQr)) throw new ErreurHttp(400, 'QR code FlexFood invalide');

  const etudiant = await prisma.etudiant.findUnique({ where: { codeQr } });
  if (!etudiant) throw etudiantIntrouvable();

  const maintenant = new Date();
  const creneau = creneauActif(maintenant);
  const montant = creneau?.montant ?? PRIX_PAR_DEFAUT;
  const service = creneau?.nom ?? serviceParHeure(maintenant);
  const id = randomUUID();

  const soldeApres = await prisma.$transaction(async (tx) => {
    const debit = await tx.etudiant.updateMany({
      where: { id: etudiant.id, solde: { gte: montant } },
      data: { solde: { decrement: montant } },
    });
    if (debit.count === 0) throw soldeInsuffisant();

    await tx.transaction.create({
      data: { id, type: 'repas', montant: -montant, dateHeure: maintenant, service, etudiantId: etudiant.id },
    });
    const { solde } = await tx.etudiant.findUniqueOrThrow({
      where: { id: etudiant.id },
      select: { solde: true },
    });
    return solde;
  });

  notifierSolde(etudiant.id, soldeApres);

  return {
    id,
    type: 'repas',
    montant: -montant,
    dateHeure: maintenant.toISOString(),
    service,
    etudiant: { matricule: etudiant.matricule, nom: etudiant.nom, prenom: etudiant.prenom, soldeApres },
  };
}

export async function effectuerRechargement(matricule, montant) {
  const etudiant = await prisma.etudiant.findUnique({ where: { matricule } });
  if (!etudiant) throw etudiantIntrouvable();

  const maintenant = new Date();
  const id = randomUUID();

  const soldeApres = await prisma.$transaction(async (tx) => {
    const { solde } = await tx.etudiant.update({
      where: { id: etudiant.id },
      data: { solde: { increment: montant } },
      select: { solde: true },
    });
    await tx.transaction.create({
      data: { id, type: 'rechargement', montant, dateHeure: maintenant, etudiantId: etudiant.id },
    });
    return solde;
  });

  notifierSolde(etudiant.id, soldeApres);

  return {
    id,
    type: 'rechargement',
    montant,
    dateHeure: maintenant.toISOString(),
    etudiant: { matricule: etudiant.matricule, nom: etudiant.nom, prenom: etudiant.prenom, soldeApres },
  };
}

// Repas et rechargements de la journée en cours.
export async function obtenirBilan() {
  const debutJour = new Date();
  debutJour.setHours(0, 0, 0, 0);

  const transactions = await prisma.transaction.findMany({
    where: { type: { in: ['repas', 'rechargement'] }, dateHeure: { gt: debutJour } },
    orderBy: { dateHeure: 'desc' },
    include: { etudiant: true },
  });

  return transactions.map((t) => ({
    id: t.id,
    type: t.type,
    montant: t.montant,
    dateHeure: t.dateHeure.toISOString(),
    service: t.service,
    etudiant: { matricule: t.etudiant.matricule, nom: t.etudiant.nom, prenom: t.etudiant.prenom },
  }));
}
