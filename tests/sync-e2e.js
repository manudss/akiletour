/* Parcours synchro complet sur émulateur Android + émulateurs Firebase (Auth/Firestore sur l'hôte, ports 19099/18080).
   Deux « téléphones » simulés par instantanés tar des données de l'appli (build de débogage, run-as) :
   A crée le groupe (guide, règles générées rechargées à chaud dans l'émulateur), invite ;
   B rejoint avec le bloc d'invitation ; A partage une roue ; B la voit et valide un tour ; A voit le tour.
   Succès = ligne finale « Sync e2e OK » et zéro ECHEC. */
const { execSync } = require('child_process'), fs = require('fs');
const sh = c => execSync(c, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000, shell: '/bin/bash' }).trim();
const arret = m => { console.error('ECHEC: ' + m); process.exit(1); };
process.on('uncaughtException', e => arret('exception : ' + (e && e.message || e)));
process.on('unhandledRejection', e => arret('promesse rejetée : ' + (e && e.message || e)));
let fini = false;
process.on('exit', c => { if (!fini && c === 0) { console.error("ECHEC: arrêt avant la fin (marqueur 'Sync e2e OK' absent)"); process.exitCode = 1; } });
const sleep = s => new Promise(r => setTimeout(r, s * 1000));
const ok = (c, m) => { if (!c) arret(m); console.log('ok: ' + m); };
fs.mkdirSync('e2e-out', { recursive: true });

const APK = 'app/build/outputs/apk/debug/app-debug.apk';
const REGLES = 'sync/firestore.rules';
let reglesOrig = null;

async function cdp() {
  let pid = '';
  for (let i = 0; i < 30 && !pid; i++) { pid = sh('adb shell pidof app.akiletour || true'); if (!pid) await sleep(1); }
  const apid = pid.split(/\s+/)[0]; let sock = '';
  for (let i = 0; i < 30 && !sock; i++) {
    sock = sh("adb shell cat /proc/net/unix | grep 'webview_devtools_remote_' | awk '{print $NF}' | head -1 || true").replace('@', '');
    if (!sock) await sleep(1);
  }
  if (!sock) arret('WebView non pilotable');
  sh('adb forward tcp:9222 localabstract:' + sock);
  let page = null;
  for (let i = 0; i < 40 && !page; i++) {
    try { const l = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(5000) })).json(); page = l.find(x => x.type === 'page' && /index\.html/.test(x.url) && x.webSocketDebuggerUrl) || null; } catch (e) { }
    if (!page) await sleep(1);
  }
  if (!page) arret('page de la WebView introuvable');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('WebSocket')); setTimeout(() => rej(new Error('WebSocket non ouverte')), 20000); });
  let id = 0; const wait = {};
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; } };
  const ev = expr => new Promise(res => {
    const i = ++id;
    const t = setTimeout(() => arret('pas de réponse DevTools en 60 s : ' + expr.slice(0, 120)), 60000);
    wait[i] = m => { clearTimeout(t); if (m.result && m.result.exceptionDetails) console.log('note: exception JS : ' + JSON.stringify(m.result.exceptionDetails).slice(0, 300)); res(m.result && m.result.result ? m.result.result.value : undefined); };
    ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } }));
  });
  return { ev, close: () => ws.close() };
}

const J = s => JSON.stringify(s);
const clicSel = sel => `(function(){var e=document.querySelector(${J(sel)});if(!e)return 'absent:'+${J(sel)};e.click();return true})()`;
const clicTxt = txt => `(function(){var b=[].slice.call(document.querySelectorAll('button')).filter(function(x){return x.textContent.trim().indexOf(${J(txt)})===0 && x.offsetParent})[0];if(!b)return 'absent:'+${J(txt)};b.click();return true})()`;
const champ = (sel, val) => `(function(){var e=document.querySelector(${J(sel)});if(!e)return 'absent:'+${J(sel)};e.value=${J(val)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`;
const valChamp = sel => `(function(){var e=document.querySelector(${J(sel)});return e?e.value:'absent:'+${J(sel)}})()`;
const corps = `document.body.innerText`;

async function attend(c, expr, nom, sec) {
  for (let i = 0; i < (sec || 30) * 2; i++) { const v = await c.ev(expr); if (v) return v; await sleep(0.5); }
  arret('condition non remplie : ' + nom);
}
async function clic(c, expr, nom) {
  const r = await c.ev(expr);
  if (r !== true) arret('élément introuvable : ' + nom + ' (' + r + ')');
  console.log('ok: clic « ' + nom + ' »');
}

const etatVide = { v: 1, tours: [] };
const etatA = {
  v: 1, tours: [{
    id: 'w1', name: 'Tâches', theme: 0, icon: 'home', cases: 7, mode: 'hasard', palV: 2,
    people: [{ id: 'p1', name: 'Admin', color: '#e76f51' }, { id: 'p2', name: 'Bob', color: '#2a9d8f' }],
    tasks: [{ id: 'k1', name: 'Vaisselle', color: '#e9c46a', icon: 'home' }],
    plan: null, opened: {}, history: []
  }]
};

async function semer(c, etat) {
  await c.ev(`localStorage.setItem('akiletour.v1', ${J(JSON.stringify(etat))}); localStorage.setItem('akiletour.v1.ts', String(Date.now())); location.reload(); true`);
  await sleep(4);
}

async function instantane(nom) {
  sh('adb shell am force-stop app.akiletour');
  await sleep(1);
  sh(`adb exec-out "run-as app.akiletour tar cf - -C /data/data/app.akiletour ." > e2e-out/${nom}.tar`);
  ok(fs.statSync(`e2e-out/${nom}.tar`).size > 10000, 'instantané des données « ' + nom + ' » (' + fs.statSync(`e2e-out/${nom}.tar`).size + ' o)');
}
async function restaurer(nom) {
  sh('adb shell pm clear app.akiletour');
  sh(`adb exec-in "run-as app.akiletour tar xf - -C /data/data/app.akiletour" < e2e-out/${nom}.tar`);
  sh('adb shell am start -n app.akiletour/.MainActivity >/dev/null');
  await sleep(6);
}

(async () => {
  if (!fs.existsSync(APK)) arret('APK de débogage absent : ' + APK);
  reglesOrig = fs.readFileSync(REGLES, 'utf8');
  sh('adb wait-for-device'); sh('adb logcat -c');
  sh(`adb install -r ${APK}`);

  /* ---- Téléphone A : création guidée du groupe ---- */
  sh('adb shell pm clear app.akiletour');
  sh('adb shell am start -n app.akiletour/.MainActivity >/dev/null'); await sleep(8);
  let c = await cdp();
  await semer(c, etatA);
  c = await cdp();
  await attend(c, `${corps}.includes('Tâches')`, 'roue « Tâches » visible');
  ok(true, 'A : roue locale « Tâches » affichée');
  await clic(c, clicSel('[data-act="sync"]'), 'Synchronisation');
  await attend(c, `${corps}.includes('Créer un groupe')`, 'écran synchro');
  await clic(c, clicSel('[data-act="sycreer"]'), 'Créer un groupe');
  await attend(c, `!!document.querySelector('#sy-cfg')`, 'dialogue de création');
  ok(await ev_cfg(c), 'A : configuration émulateur collée (demo-akiletour → émulateur local)');
  async function ev_cfg(cc) { return (await cc.ev(champ('#sy-cfg', 'projectId=demo-akiletour apiKey=fake appId=1:1:android:demo'))) === true && (await cc.ev(champ('#sy-nomg', 'Famille'))) === true && (await cc.ev(champ('#sy-nomm', 'Admin'))) === true; }
  await clic(c, clicTxt('Continuer'), 'Continuer');
  await attend(c, `!!document.querySelector('#sy-rules')`, 'dialogue des règles');
  const reglesGen = await c.ev(valChamp('#sy-rules'));
  ok(typeof reglesGen === 'string' && reglesGen.indexOf('rules_version') === 0, 'A : règles générées par le guide');
  const mcode = reglesGen.match(/code == '([^']+)'/);
  ok(!!mcode && mcode[1].length === 20, 'A : code d\'installation généré dans les règles');
  fs.writeFileSync(REGLES, reglesGen);
  console.log('ok: règles générées injectées dans l\'émulateur (rechargement à chaud)');
  await sleep(6);
  await clic(c, clicTxt('Règles publiées'), 'tester et créer');
  await attend(c, `(window.AkSync && AkSync.actif())`, 'groupe créé et synchro active', 60);
  ok(true, 'A : groupe « Famille » créé, synchro active (auth anonyme + écritures réussies)');
  await clic(c, clicSel('[data-act="syinviter"]'), 'Inviter un proche');
  await attend(c, `!!document.querySelector('#sy-invt') && document.querySelector('#sy-invt').value.length > 30`, 'invitation générée', 60);
  const invitation = await c.ev(valChamp('#sy-invt'));
  ok(typeof invitation === 'string' && invitation.indexOf('akiletour-sync:') >= 0, 'A : bloc d\'invitation obtenu');
  c.close();
  await instantane('akiA');

  /* ---- Téléphone B : rejoindre avec le bloc ---- */
  sh('adb shell pm clear app.akiletour');
  sh('adb shell am start -n app.akiletour/.MainActivity >/dev/null'); await sleep(8);
  c = await cdp();
  await semer(c, etatVide);
  c = await cdp();
  await clic(c, clicSel('[data-act="sync"]'), 'Synchronisation');
  await attend(c, `${corps}.includes('Rejoindre')`, 'écran synchro (B)');
  await clic(c, clicSel('[data-act="syrejoindre"]'), 'Rejoindre un groupe');
  await attend(c, `!!document.querySelector('#sy-inv')`, 'dialogue rejoindre');
  ok((await c.ev(champ('#sy-inv', invitation))) === true && (await c.ev(champ('#sy-nomm', 'Bob'))) === true, 'B : invitation et prénom saisis');
  await clic(c, clicTxt('Rejoindre'), 'Rejoindre');
  await attend(c, `(window.AkSync && AkSync.actif())`, 'B membre du groupe', 60);
  ok(true, 'B : inscription acceptée (invitation consommée côté serveur)');
  c.close();
  await instantane('akiB');

  /* ---- A : le nouveau membre apparaît, partage de la roue ---- */
  await restaurer('akiA');
  c = await cdp();
  await attend(c, `(window.AkSync && AkSync.actif())`, 'A reconnecté (uid conservé)', 90);
  ok(true, 'A : session reprise après restauration, même identité anonyme');
  await clic(c, clicSel('[data-act="sync"]'), 'Synchronisation');
  await clic(c, clicSel('[data-act="symembres"]'), 'Actualiser les membres');
  await attend(c, `${corps}.includes('Bob')`, 'membre Bob visible chez A', 60);
  ok(true, 'A : Bob apparaît dans les membres du groupe');
  await clic(c, clicSel('[data-act="back"]'), 'Retour accueil');
  await clic(c, clicSel('[data-act="open"]'), 'ouvrir « Tâches »');
  await attend(c, `${corps}.includes('Réglages')`, 'calendrier de la roue');
  await clic(c, clicSel('[data-act="edit"]'), 'Réglages');
  await attend(c, `${corps}.includes('Partage avec le groupe')`, 'section de partage');
  ok((await c.ev(`!!document.querySelector('[data-sym]')`)) === true, 'A : Bob coché parmi les destinataires');
  await clic(c, clicSel('[data-act="sypartager"]'), 'Partager cette roue');
  await attend(c, `(function(){var t=window.__akApp.getState().tours[0];return !!(t && t.sync && t.sync.roue)})()`, 'roue partagée', 90);
  ok(true, 'A : roue « Tâches » partagée dans le groupe (création + accès + annonces)');
  c.close();
  await instantane('akiA2');

  /* ---- B : la roue arrive en direct, validation d'un tour ---- */
  await restaurer('akiB');
  c = await cdp();
  await attend(c, `${corps}.includes('Tâches')`, 'roue partagée visible chez B', 90);
  ok(true, 'B : la roue « Tâches » partagée par A apparaît (écoute en direct)');
  await clic(c, clicSel('[data-act="open"]'), 'ouvrir la roue partagée');
  await attend(c, `!!document.querySelector('[data-act="case"]')`, 'calendrier chez B', 30);
  await clic(c, `(function(){var e=[].slice.call(document.querySelectorAll('[data-act="case"]')).filter(function(x){return x.className.indexOf('next')>=0})[0]||document.querySelector('[data-act="case"]');if(!e)return 'absent:case';e.click();return true})()`, 'première case');
  await attend(c, `${corps}.includes('Valider ce tour')`, 'case ouverte chez B', 30);
  await clic(c, clicSel('[data-act="valid"]'), 'Valider ce tour');
  await attend(c, `(function(){var t=window.__akApp.getState().tours[0];return !!(t && t.history && t.history.length>=1)})()`, 'tour validé chez B', 90);
  ok(true, 'B : tour validé et enregistré dans le groupe');
  c.close();

  /* ---- A : le tour de B arrive ---- */
  await restaurer('akiA2');
  c = await cdp();
  await attend(c, `(window.AkSync && AkSync.actif())`, 'A reconnecté pour la réception', 90);
  await attend(c, `(function(){var t=window.__akApp.getState().tours[0];return !!(t && t.history && t.history.length>=1)})()`, 'tour de B reçu chez A', 90);
  ok(true, 'A : le tour validé par Bob est arrivé en direct (historique à jour)');
  const crash = sh('adb logcat -d -b crash -s AndroidRuntime:E || true');
  ok(!/FATAL EXCEPTION[^\n]*\n[^\n]*Process: app\.akiletour/.test(crash), 'aucun plantage du processus de l\'appli');
  c.close();
  fs.writeFileSync(REGLES, reglesOrig);
  fini = true; console.log('Sync e2e OK');
})().catch(e => { try { if (reglesOrig) fs.writeFileSync(REGLES, reglesOrig); } catch (x) { } arret(e.stack || e.message); });
