import { WebSocketServer } from 'ws';
import { verifier } from './jetons.js';
import { prisma } from './db.js';

// Une connexion par étudiant : la nouvelle remplace l'ancienne.
const connexions = new Map();

export function notifierSolde(etudiantId, nouveauSolde) {
  const ws = connexions.get(etudiantId);
  if (ws && ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify({ type: 'maj_solde', solde: nouveauSolde }));
  }
}

export const nbConnexions = () => connexions.size;

const envoyer = (ws, objet) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(objet));

// Protocole : le client se connecte sur /ws puis envoie {"token": "<jwt étudiant>"}.
export function attacherWebSocket(serveurHttp) {
  const wss = new WebSocketServer({ server: serveurHttp, path: '/ws' });

  wss.on('connection', (ws) => {
    let etudiantId = null;
    ws.isAlive = true;
    ws.on('pong', () => (ws.isAlive = true));

    ws.on('message', async (brut) => {
      if (etudiantId !== null) return; // déjà authentifié
      try {
        const { token } = JSON.parse(brut.toString());
        if (!token) return envoyer(ws, { type: 'erreur', message: 'token requis' });

        const payload = verifier(token);
        const etudiant =
          payload?.etudiantId &&
          (await prisma.etudiant.findUnique({ where: { id: payload.etudiantId } }));
        if (!etudiant) {
          envoyer(ws, { type: 'erreur', message: 'token invalide' });
          return ws.close();
        }

        etudiantId = etudiant.id;
        connexions.get(etudiantId)?.close();
        connexions.set(etudiantId, ws);
        envoyer(ws, { type: 'connecte', solde: etudiant.solde });
        console.log(`[WS] ${etudiant.matricule} connecté (${connexions.size} actives)`);
      } catch {
        envoyer(ws, { type: 'erreur', message: 'message invalide' });
      }
    });

    ws.on('close', () => {
      if (etudiantId !== null && connexions.get(etudiantId) === ws) {
        connexions.delete(etudiantId);
        console.log(`[WS] étudiant ${etudiantId} déconnecté (${connexions.size} actives)`);
      }
    });
    ws.on('error', () => ws.terminate());
  });

  // Détecte et ferme les connexions mortes (téléphone qui perd le réseau).
  const battement = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);
  battement.unref(); // ne retient pas le processus à l'arrêt
  wss.on('close', () => clearInterval(battement));

  return wss;
}
