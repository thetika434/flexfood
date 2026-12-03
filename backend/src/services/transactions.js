import { randomUUID } from 'node:crypto';
import { prisma } from '../db.js';
import { ErreurHttp, soldeInsuffisant } from '../erreurs.js';
import { notifierSolde } from '../ws.js';

export async function obtenirHistorique(etudiantId) {
  const transactions = await prisma.transaction.findMany({
    where: { etudiantId },
    orderBy: { dateHeure: 'desc' },
  });

  // Une seule requête pour retrouver les noms des autres parties.
  const matricules = [...new Set(transactions.map((t) => t.autrePartiMatricule).filter(Boolean))];
  const autres = await prisma.etudiant.findMany({ where: { matricule: { in: matricules } } });
  const noms = new Map(autres.map((a) => [a.matricule, `${a.prenom} ${a.nom}`]));

  return transactions.map((t) => ({
    id: t.id,
    type: t.type,
    montant: t.montant,
    dateHeure: t.dateHeure.toISOString(),
    autrePartiMatricule: t.autrePartiMatricule,
    autrePartiNom: t.autrePartiMatricule ? (noms.get(t.autrePartiMatricule) ?? null) : null,
    service: t.service,
  }));
}

export async function effectuerTransfert(emetteurId, matriculeDestinataire, montant) {
  const emetteur = await prisma.etudiant.findUnique({ where: { id: emetteurId } });
  if (!emetteur) throw new ErreurHttp(400, 'Émetteur introuvable');
  if (emetteur.role === 'enseignant') {
    throw new ErreurHttp(403, 'Les enseignants ne peuvent pas effectuer de transferts');
  }

  const destinataire = await prisma.etudiant.findUnique({
    where: { matricule: matriculeDestinataire },
  });
  if (!destinataire) throw new ErreurHttp(400, 'Destinataire introuvable');
  if (destinataire.id === emetteur.id) {
    throw new ErreurHttp(400, 'Vous ne pouvez pas vous envoyer de l\'argent à vous-même');
  }

  const maintenant = new Date();
  const idEnvoye = randomUUID();

  const soldes = await prisma.$transaction(async (tx) => {
    // Verrouille les deux comptes (toujours dans le même ordre : pas d'interblocage).
    await tx.$queryRaw`SELECT id FROM etudiants WHERE id IN (${emetteur.id}, ${destinataire.id}) ORDER BY id FOR UPDATE`;

    // Débit conditionnel : impossible de passer sous zéro, même avec deux requêtes simultanées.
    const debit = await tx.etudiant.updateMany({
      where: { id: emetteur.id, solde: { gte: montant } },
      data: { solde: { decrement: montant } },
    });
    if (debit.count === 0) throw soldeInsuffisant();

    const [apresEmetteur, apresDestinataire] = await Promise.all([
      tx.etudiant.findUniqueOrThrow({ where: { id: emetteur.id }, select: { solde: true } }),
      tx.etudiant.update({
        where: { id: destinataire.id },
        data: { solde: { increment: montant } },
        select: { solde: true },
      }),
    ]);

    await tx.transaction.createMany({
      data: [
        {
          id: idEnvoye,
          type: 'transfert_envoye',
          montant: -montant,
          dateHeure: maintenant,
          etudiantId: emetteur.id,
          autrePartiMatricule: destinataire.matricule,
        },
        {
          id: randomUUID(),
          type: 'transfert_recu',
          montant,
          dateHeure: maintenant,
          etudiantId: destinataire.id,
          autrePartiMatricule: emetteur.matricule,
        },
      ],
    });

    return { emetteur: apresEmetteur.solde, destinataire: apresDestinataire.solde };
  });

  // Notification temps réel, seulement après validation de la transaction.
  notifierSolde(emetteur.id, soldes.emetteur);
  notifierSolde(destinataire.id, soldes.destinataire);

  return {
    id: idEnvoye,
    type: 'transfert_envoye',
    montant: -montant,
    dateHeure: maintenant.toISOString(),
    autrePartiMatricule: destinataire.matricule,
    autrePartiNom: `${destinataire.prenom} ${destinataire.nom}`,
  };
}
