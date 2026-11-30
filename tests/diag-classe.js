/* Classe la cause de disparition du processus de l'appli à partir du journal système (logcat) capturé par le test E2E.
   Ne fait que CLASSER et le dire dans le journal : aucune relance, aucun échec masqué. */
const PKG = 'app.akiletour';
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function classer(logcat, pidofVide) {
  const L = String(logcat || '').split('\n');
  const dePkg = l => l.includes(PKG);
  // 1. Plantage de l'appli elle-même : prioritaire, jamais classé en environnement.
  const plantage = L.find(l => /FATAL EXCEPTION|am_crash|am_anr|ANR in /.test(l) && dePkg(l)) || L.find((l, i) => /AndroidRuntime/.test(l) && /FATAL/.test(l) && L.slice(i, i + 4).some(dePkg));
  if (plantage) return { classe: 'plantage-appli', preuve: plantage.trim() };
  // 2. Tuerie par le système : ligne am_kill ou "Killing" visant le paquet.
  const kill = L.filter(l => (/am_kill/.test(l) || /Killing \d+:/.test(l)) && new RegExp('Killing \\d+:' + esc(PKG) + '|am_kill\\s*:\\s*\\[\\d+,\\d+,' + esc(PKG) + ',').test(l)).pop(); // la DERNIÈRE tuerie : une désinstallation ou mise à jour plus tôt dans le test en produit aussi
  if (kill) {
    if (/depends on provider com\.google\.android\.gms[^ ]*\/[^ ]* in dying proc com\.google\.android\.gms/.test(kill)) return { classe: 'tuerie-systeme-dependance-gms', preuve: kill.trim() };
    return { classe: 'tuerie-systeme-autre', preuve: kill.trim() };
  }
  if (pidofVide) return { classe: 'processus-absent-cause-inconnue', preuve: 'pidof vide, aucune ligne de tuerie ni de plantage dans le journal capturé' };
  return { classe: 'processus-present-cause-inconnue', preuve: '' };
}
module.exports = { classer };
