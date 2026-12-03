// Tests d'intégration : nécessitent une base PostgreSQL migrée (DATABASE_URL).
// Ils ne touchent qu'aux lignes dont le matricule commence par "TEST-".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import bcrypt from 'bcryptjs';
import WebSocket from 'ws';

process.env.JWT_SECRET = 'secret-de-test';
process.env.ADMIN_LOGIN = 'admin-test';
process.env.ADMIN_PASSWORD = 'mdp-test';

const { prisma } = await import('../src/db.js');
const { creerApp } = await import('../src/app.js');
const { attacherWebSocket } = await import('../src/ws.js');

let serveur;
let base;
const CODE_AGENT = '9137';

const appel = async (methode, chemin, { corps, token } = {}) => {
  const res = await fetch(base + chemin, {
    method: methode,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  return { statut: res.status, corps: await res.json() };
};

const connexion = async (matricule, pin) =>
  (await appel('POST', '/auth/connexion', { corps: { matricule, code_secret: pin } })).corps.token;

const creerEtudiant = async (matricule, solde, pin = '1234', role = 'etudiant') =>
  prisma.etudiant.create({
    data: {
      matricule, nom: 'Nom' + matricule, prenom: 'Prenom', solde, role,
      codeSecret: await bcrypt.hash(pin, 4),
      codeQr: `FLEXFOOD-${matricule}-qr1`,
    },
  });

async function nettoyer() {
  const ids = (await prisma.etudiant.findMany({ where: { matricule: { startsWith: 'TEST-' } } })).map((e) => e.id);
  await prisma.transaction.deleteMany({ where: { etudiantId: { in: ids } } });
  await prisma.etudiant.deleteMany({ where: { id: { in: ids } } });
  await prisma.agent.deleteMany({ where: { matricule: 'TEST-AGENT' } });
}

before(async () => {
  await nettoyer();
  serveur = createServer(creerApp());
  attacherWebSocket(serveur);
  await new Promise((ok) => serveur.listen(0, ok));
  base = `http://127.0.0.1:${serveur.address().port}`;

  await creerEtudiant('TEST-A', 1000);
  await creerEtudiant('TEST-B', 300);
  await creerEtudiant('TEST-NEW', 0, '0000');
  await creerEtudiant('TEST-PROF', 5000, '1234', 'enseignant');
  await creerEtudiant('TEST-RACE', 1000);
  await prisma.agent.create({
    data: { matricule: 'TEST-AGENT', nom: 'N', prenom: 'P', poste: 'Test', codeSecret: await bcrypt.hash(CODE_AGENT, 4) },
  });
});

after(async () => {
  await nettoyer();
  await prisma.$disconnect();
  serveur.closeAllConnections();
  serveur.close();
});

test('connexion étudiant : succès, mauvais code, champs manquants', async () => {
  const ok = await appel('POST', '/auth/connexion', { corps: { matricule: 'TEST-A', code_secret: '1234' } });
  assert.equal(ok.statut, 200);
  assert.equal(ok.corps.premiereConnexion, false);
  assert.equal(ok.corps.etudiant.matricule, 'TEST-A');
  assert.equal(ok.corps.etudiant.role, 'etudiant');
  assert.ok(ok.corps.token);

  const premiere = await appel('POST', '/auth/connexion', { corps: { matricule: 'TEST-NEW', code_secret: '0000' } });
  assert.equal(premiere.corps.premiereConnexion, true);

  const ko = await appel('POST', '/auth/connexion', { corps: { matricule: 'TEST-A', code_secret: '9999' } });
  assert.equal(ko.statut, 401);
  assert.equal((await appel('POST', '/auth/connexion', { corps: {} })).statut, 400);
});

test('routes protégées : refus sans jeton valide', async () => {
  assert.equal((await appel('GET', '/etudiants/moi')).statut, 401);
  assert.equal((await appel('GET', '/transactions', { token: 'faux' })).statut, 401);
  assert.equal((await appel('POST', '/agent/repas', { corps: { code_qr: 'x' } })).statut, 401);
  assert.equal((await appel('GET', '/admin/etudiants')).statut, 401);
});

test('un jeton étudiant ne donne pas accès aux routes agent/admin', async () => {
  const token = await connexion('TEST-A', '1234');
  assert.equal((await appel('GET', '/agent/bilan', { token })).statut, 401);
  assert.equal((await appel('GET', '/admin/etudiants', { token })).statut, 401);
});

test('profil, recherche par matricule, vérification et changement de code', async () => {
  const token = await connexion('TEST-A', '1234');
  const moi = await appel('GET', '/etudiants/moi', { token });
  assert.equal(moi.corps.solde, 1000);
  assert.equal(moi.corps.codeQr, 'FLEXFOOD-TEST-A-qr1');

  const autre = await appel('GET', '/etudiants/TEST-B', { token });
  assert.deepEqual(Object.keys(autre.corps).sort(), ['matricule', 'nom', 'prenom']);
  assert.equal((await appel('GET', '/etudiants/INCONNU', { token })).statut, 404);

  assert.equal((await appel('POST', '/auth/verifier-pin', { token, corps: { code_secret: '1234' } })).corps.valide, true);
  assert.equal((await appel('POST', '/auth/verifier-pin', { token, corps: { code_secret: '0000' } })).corps.valide, false);

  const t = await connexion('TEST-NEW', '0000');
  assert.equal((await appel('PUT', '/auth/changer-code', { token: t, corps: { ancien_code: '1111', nouveau_code: '4321' } })).statut, 401);
  assert.equal((await appel('PUT', '/auth/changer-code', { token: t, corps: { ancien_code: '0000', nouveau_code: 'abc' } })).statut, 400);
  assert.equal((await appel('PUT', '/auth/changer-code', { token: t, corps: { ancien_code: '0000', nouveau_code: '4321' } })).statut, 200);
  assert.ok(await connexion('TEST-NEW', '4321'), 'le nouveau code fonctionne');
});

test('transfert : succès, historique, favoris, notification WebSocket', async () => {
  const tokenA = await connexion('TEST-A', '1234');
  const tokenB = await connexion('TEST-B', '1234');

  // B écoute son solde en temps réel
  const messages = [];
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws');
  await new Promise((ok) => ws.on('open', ok));
  ws.on('message', (m) => messages.push(JSON.parse(m.toString())));
  ws.send(JSON.stringify({ token: tokenB }));
  await new Promise((ok) => setTimeout(ok, 300));
  assert.deepEqual(messages[0], { type: 'connecte', solde: 300 });

  const res = await appel('POST', '/transactions/transfert', { token: tokenA, corps: { matricule_destinataire: 'TEST-B', montant: 200 } });
  assert.equal(res.statut, 200);
  assert.equal(res.corps.montant, -200);
  assert.equal(res.corps.type, 'transfert_envoye');
  assert.equal(res.corps.autrePartiNom, 'Prenom NomTEST-B');

  await new Promise((ok) => setTimeout(ok, 300));
  assert.deepEqual(messages.at(-1), { type: 'maj_solde', solde: 500 });
  ws.close();

  assert.equal((await appel('GET', '/etudiants/moi', { token: tokenA })).corps.solde, 800);

  const histoA = (await appel('GET', '/transactions', { token: tokenA })).corps;
  assert.equal(histoA.length, 1);
  assert.equal(histoA[0].autrePartiNom, 'Prenom NomTEST-B');
  const histoB = (await appel('GET', '/transactions', { token: tokenB })).corps;
  assert.equal(histoB[0].montant, 200);
  assert.equal(histoB[0].type, 'transfert_recu');

  const favoris = (await appel('GET', '/etudiants/favoris', { token: tokenA })).corps;
  assert.deepEqual(favoris.map((f) => f.matricule), ['TEST-B']);
});

test('transfert : cas refusés', async () => {
  const token = await connexion('TEST-A', '1234');
  const t = (corps) => appel('POST', '/transactions/transfert', { token, corps });

  assert.equal((await t({ matricule_destinataire: 'TEST-B', montant: 150 })).statut, 400, 'pas multiple de 100');
  assert.equal((await t({ matricule_destinataire: 'TEST-B', montant: -100 })).statut, 400, 'négatif');
  assert.equal((await t({ matricule_destinataire: 'TEST-B', montant: '100' })).statut, 400, 'texte');
  assert.equal((await t({ montant: 100 })).statut, 400, 'destinataire manquant');
  assert.equal((await t({ matricule_destinataire: 'TEST-B', montant: 99900 })).statut, 422, 'solde insuffisant');
  assert.equal((await t({ matricule_destinataire: 'TEST-A', montant: 100 })).statut, 400, 'vers soi-même');
  assert.equal((await t({ matricule_destinataire: 'INCONNU', montant: 100 })).statut, 400, 'destinataire inconnu');

  const prof = await connexion('TEST-PROF', '1234');
  const r = await appel('POST', '/transactions/transfert', { token: prof, corps: { matricule_destinataire: 'TEST-B', montant: 100 } });
  assert.equal(r.statut, 403, 'enseignant');
});

test('transferts simultanés : le solde ne passe jamais sous zéro', async () => {
  const token = await connexion('TEST-RACE', '1234');
  const envoyer = () => appel('POST', '/transactions/transfert', { token, corps: { matricule_destinataire: 'TEST-B', montant: 1000 } });
  const resultats = await Promise.all(Array.from({ length: 8 }, envoyer));

  const statuts = resultats.map((r) => r.statut).sort();
  assert.deepEqual(statuts, [200, 422, 422, 422, 422, 422, 422, 422], 'un seul transfert passe');
  assert.equal((await appel('GET', '/etudiants/moi', { token })).corps.solde, 0);
});

test('agent : connexion, repas, rechargement, bilan', async () => {
  assert.equal((await appel('POST', '/agent/connexion', { corps: { code_secret: '0000x' } })).statut, 401);
  const login = await appel('POST', '/agent/connexion', { corps: { code_secret: CODE_AGENT } });
  assert.equal(login.statut, 200);
  assert.equal(login.corps.agent.poste, 'Test');
  const token = login.corps.token;

  const avant = (await prisma.etudiant.findUnique({ where: { matricule: 'TEST-B' } })).solde;
  const repas = await appel('POST', '/agent/repas', { token, corps: { code_qr: 'FLEXFOOD-TEST-B-qr1' } });
  assert.equal(repas.statut, 200);
  assert.ok([-100, -200].includes(repas.corps.montant));
  assert.ok(['petit_dejeuner', 'dejeuner', 'diner'].includes(repas.corps.service));
  assert.equal(repas.corps.etudiant.soldeApres, avant + repas.corps.montant);

  assert.equal((await appel('POST', '/agent/repas', { token, corps: { code_qr: 'pas-un-qr' } })).statut, 400);
  assert.equal((await appel('POST', '/agent/repas', { token, corps: { code_qr: 'FLEXFOOD-INCONNU-zz' } })).statut, 404);
  assert.equal((await appel('POST', '/agent/repas', { token, corps: { code_qr: 'FLEXFOOD-TEST-NEW-qr1' } })).statut, 422, 'solde à 0');

  const rech = await appel('POST', '/agent/rechargement', { token, corps: { matricule: 'TEST-NEW', montant: 500 } });
  assert.equal(rech.statut, 200);
  assert.equal(rech.corps.etudiant.soldeApres, 500);
  assert.equal((await appel('POST', '/agent/rechargement', { token, corps: { matricule: 'TEST-NEW', montant: 50 } })).statut, 400);
  assert.equal((await appel('POST', '/agent/rechargement', { token, corps: { matricule: 'INCONNU', montant: 100 } })).statut, 404);
  assert.equal((await appel('POST', '/agent/rechargement', { token, corps: { matricule: 'TEST-NEW' } })).statut, 400);

  const bilan = (await appel('GET', '/agent/bilan', { token })).corps;
  const types = new Set(bilan.filter((t) => t.etudiant.matricule.startsWith('TEST-')).map((t) => t.type));
  assert.ok(types.has('repas') && types.has('rechargement'));
});

test('admin : connexion et listes', async () => {
  assert.equal((await appel('POST', '/admin/connexion', { corps: { login: 'admin-test', mot_de_passe: 'faux' } })).statut, 401);
  const { statut, corps } = await appel('POST', '/admin/connexion', { corps: { login: 'admin-test', mot_de_passe: 'mdp-test' } });
  assert.equal(statut, 200);

  const etudiants = await appel('GET', '/admin/etudiants', { token: corps.token });
  assert.ok(etudiants.corps.some((e) => e.matricule === 'TEST-A'));
  assert.equal(etudiants.corps[0].codeSecret, undefined, 'le code secret ne sort jamais');
  const tx = await appel('GET', '/admin/transactions', { token: corps.token });
  assert.ok(tx.corps.length > 0 && tx.corps[0].etudiant.matricule);
  assert.equal((await appel('GET', '/admin/agents', { token: corps.token })).statut, 200);
});

test('limiteur : blocage après 5 mauvais codes, puis le bon code est aussi refusé', async () => {
  const essai = (pin) => appel('POST', '/auth/connexion', { corps: { matricule: 'TEST-PROF', code_secret: pin } });
  for (let i = 0; i < 5; i++) assert.equal((await essai('0001')).statut, 401);
  assert.equal((await essai('0001')).statut, 429);
  assert.equal((await essai('1234')).statut, 429);
});

test('erreurs : JSON invalide et route inconnue', async () => {
  const res = await fetch(base + '/auth/connexion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{pas du json' });
  assert.equal(res.status, 400);
  assert.equal((await appel('GET', '/nimporte/quoi')).statut, 404);
  assert.equal((await appel('GET', '/health')).corps.status, 'ok');
});
