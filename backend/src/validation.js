import { ErreurHttp } from './erreurs.js';

const MONTANT_MAX = 1_000_000;

export const texte = (v) => (typeof v === 'string' && v.trim() !== '' ? v : null);

// Montant FCFA : entier strictement positif, multiple de 100.
export function validerMontant(v) {
  if (!Number.isInteger(v) || v <= 0 || v > MONTANT_MAX || v % 100 !== 0) {
    throw new ErreurHttp(400, 'Le montant doit être un multiple de 100 FCFA');
  }
  return v;
}
