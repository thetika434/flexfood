import { prisma } from '../db.js';

export async function obtenirProfil(etudiantId) {
  const e = await prisma.etudiant.findUnique({ where: { id: etudiantId } });
  if (!e) return null;
  return { matricule: e.matricule, nom: e.nom, prenom: e.prenom, solde: e.solde, codeQr: e.codeQr };
}

export async function chercherParMatricule(matricule) {
  const e = await prisma.etudiant.findUnique({ where: { matricule } });
  if (!e) return null;
  return { matricule: e.matricule, nom: e.nom, prenom: e.prenom };
}

// Les 5 étudiants à qui l'on a le plus souvent envoyé de l'argent.
export async function obtenirFavoris(etudiantId) {
  const lignes = await prisma.$queryRaw`
    SELECT e.matricule, e.nom, e.prenom
    FROM transactions t
    JOIN etudiants e ON e.matricule = t.autre_parti_matricule
    WHERE t.etudiant_id = ${etudiantId}
      AND t.type = 'transfert_envoye'
    GROUP BY e.matricule, e.nom, e.prenom
    ORDER BY COUNT(*) DESC
    LIMIT 5`;
  return lignes;
}
