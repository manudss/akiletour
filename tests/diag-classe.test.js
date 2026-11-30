const assert = require('assert'), fs = require('fs'), path = require('path');
const { classer } = require('./diag-classe.js');
const lire = f => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const reel = lire('logcat-tuerie-gms.txt');
// Preuve réelle : run 46373965068, job emulator (34), tuerie par dépendance au processus GMS mort.
let r = classer(reel, true); assert.strictEqual(r.classe, 'tuerie-systeme-dependance-gms', r.classe); assert(/FontsProvider/.test(r.preuve));
// Négatif : même journal + plantage de l'appli => plantage, jamais environnement.
r = classer(reel + '\n11-30 07:35:59.000  6388  6388 E AndroidRuntime: FATAL EXCEPTION: main\n11-30 07:35:59.001  6388  6388 E AndroidRuntime: Process: app.akiletour, PID: 6388\n', true); assert.strictEqual(r.classe, 'plantage-appli');
r = classer('11-30 07:36:00.000 524 1 I am_crash: [0,6388,app.akiletour,0,java.lang.Foo]', true); assert.strictEqual(r.classe, 'plantage-appli');
// Négatif : GMS mort mais l'appli n'a pas été tuée => pas de tuerie attribuée.
const sansAppli = reel.split('\n').filter(l => !/Killing 6388|am_kill : \[0,6388/.test(l)).join('\n'); r = classer(sansAppli, true); assert.strictEqual(r.classe, 'processus-absent-cause-inconnue');
// Négatif : tuerie d'un AUTRE paquet par dépendance GMS : ne concerne pas l'appli.
r = classer('11-30 07:36:00.042 524 1 I ActivityManager: Killing 999:com.autre.app/u0a1 (adj 0): depends on provider com.google.android.gms/.x in dying proc com.google.android.gms.persistent (adj -10000)', true); assert.strictEqual(r.classe, 'processus-absent-cause-inconnue');
// Négatif : tuerie de l'appli pour une autre raison.
r = classer('11-30 07:36:00.042 524 1 I ActivityManager: Killing 6388:app.akiletour/u0a194 (adj 900): empty #17', true); assert.strictEqual(r.classe, 'tuerie-systeme-autre');
// Négatif : processus présent, rien de suspect.
r = classer('', false); assert.strictEqual(r.classe, 'processus-present-cause-inconnue');
// Preuve réelle n°2 (run 46376323019 tentative 2, job 34) : une tuerie légitime plus tôt (deletePackageX, désinstallation du test) puis la tuerie GMS : c'est la dernière qui compte.
r = classer(lire('morts-run2-34.txt'), true); assert.strictEqual(r.classe, 'tuerie-systeme-dependance-gms', r.classe);
console.log('Classement des disparitions de processus OK (réel + 6 cas négatifs)');
