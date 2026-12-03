import { timingSafeEqual, createHash } from 'node:crypto';
import { ErreurHttp } from '../erreurs.js';
import { extraireBearer, verifier } from '../jetons.js';

export function exigerEtudiant(req, _res, next) {
  const token = extraireBearer(req);
  if (!token) throw new ErreurHttp(401, 'Token manquant');
  const payload = verifier(token);
  if (!payload?.etudiantId) throw new ErreurHttp(401, 'Token invalide ou expiré');
  req.etudiantId = payload.etudiantId;
  next();
}

export function exigerAgent(req, _res, next) {
  const token = extraireBearer(req);
  if (!token) throw new ErreurHttp(401, 'Token agent manquant');
  if (verifier(token)?.role !== 'agent') throw new ErreurHttp(401, 'Token agent invalide ou expiré');
  next();
}

export function exigerAdmin(req, _res, next) {
  const token = extraireBearer(req);
  if (!token || verifier(token)?.role !== 'admin') throw new ErreurHttp(401, 'Accès refusé');
  next();
}

// Comparaison à temps constant (évite de deviner un mot de passe par mesure de durée).
export function egalSecurise(a, b) {
  const h = (v) => createHash('sha256').update(String(v)).digest();
  return timingSafeEqual(h(a), h(b));
}
