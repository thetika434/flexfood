import bcrypt from 'bcryptjs';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { signer } from '../jetons.js';

export async function connexion(matricule, codeSecret) {
  const etudiant = await prisma.etudiant.findUnique({ where: { matricule } });
  if (!etudiant || !(await bcrypt.compare(codeSecret, etudiant.codeSecret))) return null;

  return {
    token: signer({ etudiantId: etudiant.id, matricule }, config.dureeTokenEtudiant),
    // Le code initial attribué à la création du compte est 0000 : l'appli force alors son changement.
    premiereConnexion: codeSecret === '0000',
    etudiant: {
      matricule: etudiant.matricule,
      nom: etudiant.nom,
      prenom: etudiant.prenom,
      solde: etudiant.solde,
      codeQr: etudiant.codeQr,
      role: etudiant.role,
    },
  };
}

export async function verifierPin(etudiantId, codeSecret) {
  const etudiant = await prisma.etudiant.findUnique({ where: { id: etudiantId } });
  return !!etudiant && bcrypt.compare(codeSecret, etudiant.codeSecret);
}

export async function changerCode(etudiantId, ancienCode, nouveauCode) {
  if (!(await verifierPin(etudiantId, ancienCode))) return false;
  await prisma.etudiant.update({
    where: { id: etudiantId },
    data: { codeSecret: await bcrypt.hash(nouveauCode, 10) },
  });
  return true;
}
