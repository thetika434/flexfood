import jwt from 'jsonwebtoken';
import { config } from './config.js';

const OPTIONS = { issuer: 'flexfood' };

export function signer(payload, expiresIn) {
  return jwt.sign(payload, config.jwtSecret, { ...OPTIONS, expiresIn });
}

// Retourne le contenu du jeton, ou null s'il est invalide / expiré.
export function verifier(token) {
  try {
    return jwt.verify(token, config.jwtSecret, OPTIONS);
  } catch {
    return null;
  }
}

export function extraireBearer(req) {
  const entete = req.headers.authorization ?? '';
  return entete.startsWith('Bearer ') ? entete.slice(7) : null;
}
