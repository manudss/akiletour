/* Navigation du calendrier par dates vers le mois qui contient un jour donné.
 * La grille n'affiche que les jours du mois courant de la vue : un jour d'un autre mois est « absent » (pas grisé).
 * Utilisé par le test Android (émulateur) et par tests/cal-mois.test.js. */
async function versMoisDe(jour, { cell, prev, wait }) {
  for (let i = 0; i < 3 && (await cell(jour)) === 'absent'; i++) { await prev(); await wait(0.4); }
  return (await cell(jour)) !== 'absent';
}
/* Jour + n, en calendrier civil (UTC midi : pas de piège d'heure d'été). */
function plusJours(ymd, n) { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
module.exports = { versMoisDe, plusJours };
