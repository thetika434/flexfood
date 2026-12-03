// Usage : node scripts/ajouter-agent.js <code_secret> [matricule] [prenom] [nom] [poste]
// Exemple : node scripts/ajouter-agent.js 4821 AGENT-001 Awa Traore "Cafétéria ESATIC"
// Attention : les agents se connectent avec leur seul code secret, il doit être unique.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const [code, matricule = 'AGENT-001', prenom = 'Agent', nom = 'FlexFood', poste = 'Cafétéria ESATIC'] =
  process.argv.slice(2);
if (!code || code.length < 4) {
  console.error('Usage : node scripts/ajouter-agent.js <code_secret (4 caractères min.)> [matricule] [prenom] [nom] [poste]');
  process.exit(1);
}

const prisma = new PrismaClient();
for (const autre of await prisma.agent.findMany({ where: { matricule: { not: matricule } } })) {
  if (await bcrypt.compare(code, autre.codeSecret)) {
    console.error(`❌ Ce code est déjà utilisé par l'agent ${autre.matricule}. Choisis-en un autre.`);
    process.exit(1);
  }
}

const codeSecret = await bcrypt.hash(code, 10);
await prisma.agent.upsert({
  where: { matricule },
  create: { matricule, prenom, nom, poste, codeSecret },
  update: { prenom, nom, poste, codeSecret },
});
await prisma.$disconnect();
console.log(`✅ Agent ${matricule} enregistré`);
