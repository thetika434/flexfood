// Limiteur d'essais ratés en mémoire : protège les codes PIN à 4 chiffres
// contre les attaques par force brute. Seuls les ÉCHECS sont comptés.
export class Limiteur {
  constructor(maxEchecs = 5, fenetreMs = 15 * 60 * 1000) {
    this.maxEchecs = maxEchecs;
    this.fenetreMs = fenetreMs;
    this.essais = new Map(); // clé -> { nb, debut }
    setInterval(() => this.purger(), 60_000).unref();
  }

  bloque(cle) {
    const e = this.essais.get(cle);
    if (!e) return false;
    if (Date.now() - e.debut > this.fenetreMs) {
      this.essais.delete(cle);
      return false;
    }
    return e.nb >= this.maxEchecs;
  }

  echec(cle) {
    const e = this.essais.get(cle);
    if (!e || Date.now() - e.debut > this.fenetreMs) {
      this.essais.set(cle, { nb: 1, debut: Date.now() });
    } else {
      e.nb += 1;
    }
  }

  reussite(cle) {
    this.essais.delete(cle);
  }

  purger() {
    const maintenant = Date.now();
    for (const [cle, e] of this.essais) {
      if (maintenant - e.debut > this.fenetreMs) this.essais.delete(cle);
    }
  }
}
