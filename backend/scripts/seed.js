// Données de démonstration (développement uniquement) : npm run db:seed
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus : le seed de démonstration ne doit pas tourner en production.');
  process.exit(1);
}

const prisma = new PrismaClient();
const il_y_a = (heures) => new Date(Date.now() - heures * 3600_000);

const etudiants = [
  { matricule: '21-ESATIC-0045', nom: 'Thetika', prenom: 'Josua', solde: 10000, pin: '1234', qr: 'a1b2c3d4' },
  { matricule: '22-ESATIC-0012', nom: 'Diallo', prenom: 'Kyra', solde: 5500, pin: '5678', qr: 'b2c3d4e5' },
  { matricule: '21-ESATIC-0456', nom: 'Kouassi', prenom: 'Maman', solde: 2000, pin: '4321', qr: 'c3d4e5f6' },
  { matricule: '23-ESATIC-0987', nom: 'Thetika', prenom: 'David', solde: 8000, pin: '1111', qr: 'd4e5f6a7' },
  { matricule: '22-ESATIC-0543', nom: 'Gondo', prenom: 'Arnaud', solde: 3500, pin: '2222', qr: 'e5f6a7b8' },
  { matricule: '20-ESATIC-0123', nom: 'Jay', prenom: 'Noah', solde: 1500, pin: '3333', qr: 'f6a7b8c9' },
];

for (const e of etudiants) {
  const codeSecret = await bcrypt.hash(e.pin, 10);
  await prisma.etudiant.upsert({
    where: { matricule: e.matricule },
    create: {
      matricule: e.matricule, nom: e.nom, prenom: e.prenom, solde: e.solde,
      codeSecret, codeQr: `FLEXFOOD-${e.matricule}-${e.qr}`,
    },
    update: { solde: e.solde },
  });
  console.log(`  ✓ ${e.prenom} ${e.nom} (${e.matricule}) — PIN ${e.pin}`);
}

const principal = await prisma.etudiant.findUniqueOrThrow({ where: { matricule: '21-ESATIC-0045' } });
const transactions = [
  { id: 'seed-0007', type: 'transfert_recu', montant: 500, dateHeure: il_y_a(14), autrePartiMatricule: '22-ESATIC-0012' },
  { id: 'seed-0006', type: 'repas', montant: -200, dateHeure: il_y_a(30), service: 'dejeuner' },
  { id: 'seed-0005', type: 'rechargement', montant: 5000, dateHeure: il_y_a(34) },
  { id: 'seed-0004', type: 'transfert_envoye', montant: -200, dateHeure: il_y_a(50), autrePartiMatricule: '22-ESATIC-0012' },
  { id: 'seed-0003', type: 'repas', montant: -200, dateHeure: il_y_a(54), service: 'dejeuner' },
  { id: 'seed-0002', type: 'transfert_envoye', montant: -1200, dateHeure: il_y_a(72), autrePartiMatricule: '22-ESATIC-0012' },
  { id: 'seed-0001', type: 'repas', montant: -100, dateHeure: il_y_a(80), service: 'petit_dejeuner' },
];
for (const t of transactions) {
  await prisma.transaction.upsert({
    where: { id: t.id },
    create: { ...t, etudiantId: principal.id },
    update: {},
  });
  console.log(`  ✓ ${t.id} (${t.type})`);
}

await prisma.$disconnect();
console.log('Seed terminé.');
