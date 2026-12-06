// Usage : node scripts/ajouter-etudiant.js <matricule> <prenom> <nom> <pin> [role] [solde]
// Exemple : node scripts/ajouter-etudiant.js 25-ESATIC0001 Kouame Ange 1234
// Si le matricule existe déjà : nom, prénom et code sont mis à jour (le solde est conservé).
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const [matricule, prenom, nom, pin, role = 'etudiant', solde = '0'] = process.argv.slice(2);
if (!matricule || !prenom || !nom || !/^\d{4}$/.test(pin ?? '')) {
  console.error('Usage : node scripts/ajouter-etudiant.js <matricule> <prenom> <nom> <pin à 4 chiffres> [role] [solde]');
  process.exit(1);
}
if (!['etudiant', 'enseignant'].includes(role)) {
  console.error('Le rôle doit être "etudiant" ou "enseignant".');
  process.exit(1);
}

const prisma = new PrismaClient();
const codeSecret = await bcrypt.hash(pin, 10);
const codeQr = `FLEXFOOD-${matricule}-${randomUUID()}`; // suffixe UUID : format attendu par l'appli

await prisma.etudiant.upsert({
  where: { matricule },
  create: { matricule, prenom, nom, role, solde: Number(solde), codeSecret, codeQr },
  update: { prenom, nom, role, codeSecret },
});
await prisma.$disconnect();
console.log(`✅ ${prenom} ${nom} (${matricule}) enregistré — rôle : ${role}`);
