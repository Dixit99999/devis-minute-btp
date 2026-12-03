/**
 * Domaine canonique public pour tous les liens partagés avec les clients (?sign=...).
 * Évite d'envoyer un lien *.vercel.app si l'artisan ouvre l'app sur le domaine de prévisualisation.
 * En développement local (localhost / 127.0.0.1), conserve l'origine locale.
 */
const CANONICAL_APP_URL = (
  import.meta.env.VITE_APP_URL || 'https://devis.graffias.fr'
).replace(/\/$/, '');

export function getPublicAppUrl(): string {
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return window.location.origin.replace(/\/$/, '');
    }
  }
  return CANONICAL_APP_URL;
}

export const PUBLIC_APP_URL = getPublicAppUrl();

export function buildPublicSignUrl(signTokenOrId: string): string {
  return `${getPublicAppUrl()}/?sign=${encodeURIComponent(signTokenOrId)}`;
}
