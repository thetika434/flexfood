// Usage : node scripts/reset-code.js <nouveau_pin> <matricule> [matricule…]
// Exemple : node scripts/reset-code.js 1234 25-ESATIC0698BC 25-ESATIC0703AB
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const [pin, ...matricules] = process.argv.slice(2);
if (!/^\d{4}$/.test(pin ?? '') || matricules.length === 0) {
  console.error('Usage : node scripts/reset-code.js <nouveau_pin à 4 chiffres> <matricule> [matricule…]');
  process.exit(1);
}

const prisma = new PrismaClient();
const codeSecret = await bcrypt.hash(pin, 10);
for (const matricule of matricules) {
  const { count } = await prisma.etudiant.updateMany({ where: { matricule }, data: { codeSecret } });
  console.log(count ? `✅ ${matricule} → code réinitialisé` : `❌ ${matricule} introuvable`);
}
await prisma.$disconnect();
