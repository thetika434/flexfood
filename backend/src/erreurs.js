// Erreur métier : porte le code HTTP et le message renvoyé à l'appli.
export class ErreurHttp extends Error {
  constructor(statut, message) {
    super(message);
    this.statut = statut;
  }
}

export const soldeInsuffisant = () => new ErreurHttp(422, 'Solde insuffisant');
export const etudiantIntrouvable = () => new ErreurHttp(404, 'Étudiant introuvable');
