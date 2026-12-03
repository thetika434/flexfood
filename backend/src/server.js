import { createServer } from 'node:http';
import { config } from './config.js';
import { prisma } from './db.js';
import { creerApp } from './app.js';
import { attacherWebSocket } from './ws.js';

const serveur = createServer(creerApp());
attacherWebSocket(serveur);

serveur.listen(config.port, '0.0.0.0', () => {
  console.log(`Serveur FlexFood démarré sur http://localhost:${config.port} (TZ=${process.env.TZ})`);
});

async function arreter(signal) {
  console.log(`${signal} reçu : arrêt en cours…`);
  serveur.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => arreter('SIGTERM'));
process.on('SIGINT', () => arreter('SIGINT'));
