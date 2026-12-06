// Importe des étudiants depuis un fichier CSV (colonnes : Matricule,Nom,Prénoms).
//
// Usage local :   node scripts/importer-etudiants.js data/etudiants.csv
// Dans Docker :   docker compose exec -T backend node scripts/importer-etudiants.js - < backend/data/etudiants.csv
//                 ("-" = lire le fichier sur l'entrée standard)
//
// Chaque nouvel étudiant reçoit : solde 0, un QR code unique, et le code initial 0000.
// Avec 0000, l'appli oblige l'étudiant à choisir son propre code à la première connexion.
// Un étudiant déjà présent n'est PAS écrasé : seul son nom/prénom est mis à jour
// (son code, son solde et son QR sont conservés).
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const CODE_INITIAL = '0000';

const source = process.argv[2];
if (!source) {
  console.error('Usage : node scripts/importer-etudiants.js <fichier.csv | ->');
  process.exit(1);
}

const contenu = readFileSync(source === '-' ? 0 : source, 'utf8').replace(/^﻿/, '');
const lignes = contenu.split(/\r?\n/).filter((l) => l.trim() !== '');
lignes.shift(); // en-tête

const etudiants = [];
const erreurs = [];
lignes.forEach((ligne, i) => {
  const [matricule, nom, ...reste] = ligne.split(',').map((c) => c.trim());
  const prenom = reste.join(',').trim();
  if (!matricule || !nom || !prenom || matricule.length > 20 || nom.length > 50 || prenom.length > 50) {
    erreurs.push(`ligne ${i + 2} invalide : ${ligne}`);
  } else {
    etudiants.push({ matricule, nom, prenom });
  }
});
if (erreurs.length) {
  console.error(erreurs.join('\n'));
  console.error('Import annulé : corrige le fichier.');
  process.exit(1);
}

const doublons = etudiants.map((e) => e.matricule).filter((m, i, t) => t.indexOf(m) !== i);
if (doublons.length) {
  console.error(`Matricules en double dans le fichier : ${[...new Set(doublons)].join(', ')}`);
  process.exit(1);
}

const prisma = new PrismaClient();
const codeSecret = await bcrypt.hash(CODE_INITIAL, 10); // même hash pour tous (même code initial)
let crees = 0;
let existants = 0;

for (const e of etudiants) {
  const avant = await prisma.etudiant.findUnique({ where: { matricule: e.matricule } });
  await prisma.etudiant.upsert({
    where: { matricule: e.matricule },
    create: {
      ...e,
      solde: 0,
      codeSecret,
      codeQr: `FLEXFOOD-${e.matricule}-${randomUUID()}`, // suffixe UUID : format attendu par l'appli
    },
    update: { nom: e.nom, prenom: e.prenom },
  });
  if (avant) existants++;
  else crees++;
}

await prisma.$disconnect();
console.log(`✅ ${crees} étudiant(s) créé(s), ${existants} déjà présent(s) (mis à jour).`);
console.log(`   Code initial : ${CODE_INITIAL} (changement obligatoire à la première connexion)`);
