/* Vérifie que le texte des règles embarqué dans l'appli (sync.js) est identique
   au fichier canonique sync/firestore.rules testé sur l'émulateur. */
const fs = require('fs');
const sync = fs.readFileSync('app/src/main/assets/sync.js', 'utf8');
const m = sync.match(/\/\*REGLES-DEBUT\*\/\s*var REGLES_MODELE = '([\s\S]*?)';\s*\/\*REGLES-FIN\*\//);
if (!m) { console.error('ECHEC: bloc REGLES_MODELE introuvable dans sync.js'); process.exit(1); }
/* Le modèle est une chaîne JS entre apostrophes : on l'évalue comme le ferait le moteur. */
const embarque = eval("'" + m[1] + "'");
const canonique = fs.readFileSync('sync/firestore.rules', 'utf8');
if (embarque === canonique) { console.log('ok: règles embarquées identiques au fichier canonique'); process.exit(0); }
const a = embarque.split('\n'), b = canonique.split('\n');
for (let i = 0; i < Math.max(a.length, b.length); i++) {
  if (a[i] !== b[i]) { console.error('ECHEC: divergence ligne ' + (i + 1) + ':\n  sync.js : ' + JSON.stringify(a[i]) + '\n  canonique: ' + JSON.stringify(b[i])); process.exit(1); }
}
console.error('ECHEC: divergence de fin de fichier');
process.exit(1);
