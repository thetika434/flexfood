import 'dotenv/config';

// Fuseau horaire : les créneaux repas et le bilan du jour dépendent de l'heure locale.
process.env.TZ ||= 'Africa/Abidjan';

const production = process.env.NODE_ENV === 'production';

function secret(nom, valeurDev) {
  const valeur = process.env[nom];
  if (valeur) return valeur;
  if (production) {
    throw new Error(`Variable d'environnement ${nom} obligatoire en production`);
  }
  console.warn(`[config] ${nom} absent : valeur de DÉVELOPPEMENT utilisée (jamais en production)`);
  return valeurDev;
}

export const config = {
  production,
  port: Number(process.env.PORT) || 8080,
  jwtSecret: secret('JWT_SECRET', 'dev-jwt-secret-a-changer'),
  adminLogin: secret('ADMIN_LOGIN', 'admin'),
  adminPassword: secret('ADMIN_PASSWORD', '1234'),
  dureeTokenEtudiant: '7d',
  dureeTokenAgent: '30d',
  dureeTokenAdmin: '12h',
};
