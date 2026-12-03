/* Parcours synchro complet : DEUX APPLIS installees et actives EN MEME TEMPS sur le meme emulateur
   Android (app.akiletour et app.akiletour.b, builds de debogage -PappId), emulates Firebase
   (Auth/Firestore sur l'hote, ports 19099/18080). Chaque appli est pilotee par sa propre socket
   DevTools (webview_devtools_remote_<pid>, un port local par appli).
   Sequence : A cree le groupe (guide, regles generees rechargees a chaud), invite ; B rejoint ;
   A partage une roue ; B la recoit EN DIRECT, ecran d'accueil reste ouvert ; conflit de validation
   simultanee (premier gagnant, adoption identique des deux cotes, attribution relue cote serveur) ;
   reception en direct chez A, calendrier ouvert ; HORS LIGNE (coupure reelle de l'emulateur,
   symetrique — les deux applis partagent la radio) : B valide, l'ecriture part en file, A ne
   recoit rien pendant la coupure, le tour est synchronise au retour du reseau sans doublon ;
   REPRISE apres mort de processus : B tue puis relance, synchro reactivee d'elle-meme, meme
   identite, reception en direct du tour suivant (comportement distinct de la continuite) ;
   revocation de B par A (organisateur) : l'ecriture de B est refusee visiblement,
   ses donnees locales sont conservees, et il ne recoit plus rien.
   Limites connues : la coupure est symetrique (pas de coupure d'un seul client) et l'emulateur
   Firestore est en memoire (un redemarrage perdrait le groupe).
   Succes = ligne finale « Sync e2e OK » et zero ECHEC. */
const { execSync } = require('child_process'), fs = require('fs');
const sh = c => execSync(c, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000, shell: '/bin/bash' }).trim();
const arret = m => { console.error('ECHEC: ' + m); process.exit(1); };
process.on('uncaughtException', e => arret('exception : ' + (e && e.message || e)));
process.on('unhandledRejection', e => arret('promesse rejetee : ' + (e && e.message || e)));
let fini = false;
process.on('exit', c => { if (!fini && c === 0) { console.error("ECHEC: arret avant la fin (marqueur 'Sync e2e OK' absent)"); process.exitCode = 1; } });
const sleep = s => new Promise(r => setTimeout(r, s * 1000));
/* ok() lève (et non quitte) : le catch principal déverse le diagnostic (espion, états) avant la sortie. */
const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok: ' + m); };
fs.mkdirSync('e2e-out', { recursive: true });

const PKGA = 'app.akiletour', PKGB = 'app.akiletour.b';
const APKA = '.e2e-apk/app-a-debug.apk';
const APKB = '.e2e-apk/app-b-debug.apk';
const REGLES = 'sync/firestore.rules';
let reglesOrig = null;

/* Connexion DevTools a la WebView d'UNE appli, par son pid (socket webview_devtools_remote_<pid>). */
/* relance : reservee aux fenetres de PREPARATION (amorcage, mise au premier plan avant
   jointure). Pendant les phases de preuve (continuite live, concurrence, revocation),
   vivant() reconnecte sans relances internes — une mort y est un constat, pas un relancer. */
async function cdpPour(pkg, port, relance) {
  let pid = '';
  for (let i = 0; i < 45 && !pid; i++) {
    pid = sh('adb shell pidof ' + pkg + ' || true').split(/\s+/)[0];
    if (!pid) {
      if (relance && (i === 15 || i === 30)) {
        console.log('note: ' + pkg + ' absent a ' + i + ' s — crash recent : ' + sh('adb logcat -d -b crash -t 10 || true').trim().slice(0, 400));
        console.log('note: relance de ' + pkg + ' ; lanceur : ' + sh('adb shell monkey -p ' + pkg + ' -c android.intent.category.LAUNCHER 1 2>&1 | tail -3 || true').trim().slice(0, 200));
      }
      await sleep(1);
    }
  }
  if (!pid) throw new Error('processus introuvable : ' + pkg + ' — crash recent : ' + sh('adb logcat -d -b crash -t 20 || true').slice(0, 800));
  let sock = '';
  for (let i = 0; i < 30 && !sock; i++) {
    sock = sh("adb shell cat /proc/net/unix | grep -o 'webview_devtools_remote_" + pid + "' | head -1 || true");
    if (!sock) await sleep(1);
  }
  if (!sock) throw new Error('WebView non pilotable (' + pkg + ', pid ' + pid + ')');
  sh('adb forward tcp:' + port + ' localabstract:' + sock);
  let page = null;
  for (let i = 0; i < 40 && !page; i++) {
    try { const l = await (await fetch('http://127.0.0.1:' + port + '/json', { signal: AbortSignal.timeout(5000) })).json(); page = l.find(x => x.type === 'page' && /index\.html/.test(x.url) && x.webSocketDebuggerUrl) || null; } catch (e) { }
    if (!page) await sleep(1);
  }
  if (!page) arret('page de la WebView introuvable (' + pkg + ')');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('WebSocket')); setTimeout(() => rej(new Error('WebSocket non ouverte')), 20000); });
  let id = 0; const wait = {};

  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; } };
  const ev = expr => new Promise(res => {
    const i = ++id;
    const t = setTimeout(async () => { try { await diag(); } catch (e) { } arret('pas de reponse DevTools en 60 s (' + pkg + ') : ' + expr.slice(0, 120)); }, 60000);
    wait[i] = m => { clearTimeout(t); if (m.result && m.result.exceptionDetails) console.log('note: exception JS (' + pkg + ') : ' + JSON.stringify(m.result.exceptionDetails).slice(0, 300)); res(m.result && m.result.result ? m.result.result.value : undefined); };
    ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } }));
  });
  /* Evaluation a timeout court, jamais fatale : pour le diagnostic et les sondes de vie. */
  const evDouce = (expr, sec) => Promise.race([ev(expr), sleep(sec || 10).then(() => undefined)]);
  return { ev, evDouce, close: () => ws.close() };
}

const J = s => JSON.stringify(s);
const clicSel = sel => `(function(){var e=document.querySelector(${J(sel)});if(!e)return 'absent:'+${J(sel)};e.click();return true})()`;
const clicTxt = txt => `(function(){var b=[].slice.call(document.querySelectorAll('button')).filter(function(x){return x.textContent.trim().indexOf(${J(txt)})===0 && x.offsetParent})[0];if(!b)return 'absent:'+${J(txt)};b.click();return true})()`;
/* Variante limitee au dialogue (#dlg vient APRES #app dans le DOM : un clicTxt global sur un
   libelle comme « Rejoindre » taperait le bouton « Rejoindre un groupe » de l'ecran). */
const clicDlg = txt => `(function(){var b=[].slice.call(document.querySelectorAll('#dlg button')).filter(function(x){return x.textContent.trim().indexOf(${J(txt)})===0 && x.offsetParent})[0];if(!b)return 'absent:'+${J(txt)};b.click();return true})()`;
const champ = (sel, val) => `(function(){var e=document.querySelector(${J(sel)});if(!e)return 'absent:'+${J(sel)};e.value=${J(val)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`;
const valChamp = sel => `(function(){var e=document.querySelector(${J(sel)});return e?e.value:'absent:'+${J(sel)}})()`;
const corps = `document.body.innerText`;

async function attend(c, expr, nom, sec) {
  for (let i = 0; i < (sec || 30) * 2; i++) { const v = await c.ev(expr); if (v) return v; await sleep(0.5); }
  throw new Error('condition non remplie : ' + nom);
}
async function clic(c, expr, nom) {
  const r = await c.ev(expr);
  if (r !== true) throw new Error('element introuvable : ' + nom + ' (' + r + ')');
  console.log('ok: clic « ' + nom + ' »');
}
const avantPlan = pkg => { sh('adb shell monkey -p ' + pkg + ' -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true'); };
/* Espion de synchro : enveloppe __syncRes/__syncEvt du document courant (après chargement de
   sync.js) et journalise réponses et événements du pont. Sans effet sur le comportement. */
let jetonBanc = 0; const jetonsAttendus = {};
const instrumenter = (c, nom) => { const j = (nom || '?') + '#' + (++jetonBanc); if (nom) jetonsAttendus[nom] = j; return c.evDouce(`window.__bancJeton = ${JSON.stringify(j)}; (function(){
  window.__synclog = window.__synclog || [];
  var cap = function(k, j){ try { window.__synclog.push({ t: Date.now(), k: k, j: String(j && typeof j === 'object' ? JSON.stringify(j) : j).slice(0, 400) }); if (window.__synclog.length > 200) window.__synclog.shift(); } catch (e) {} };
  if (window.__syncRes && !window.__syncRes.__espion) { var f = window.__syncRes; window.__syncRes = function(cb, json){ cap('res', cb + ' ' + (json && typeof json === 'object' ? JSON.stringify(json) : json)); return f.apply(this, arguments); }; window.__syncRes.__espion = true; }
  if (window.AkSync && AkSync.valider && !AkSync.valider.__espion) { var v = AkSync.valider; AkSync.valider = function(t, rr){ cap('app', 'valider n=' + (rr && rr.n)); return v.apply(this, arguments); }; AkSync.valider.__espion = true; }
  if (window.__syncEvt && !window.__syncEvt.__espion) { var g = window.__syncEvt; window.__syncEvt = function(json){ var resume = json; if (json && json.type === 'tours') { try { resume = 'tours [' + json.tours.map(function(t){ return t.numero + (t.enAttente ? '(att)' : ''); }).join(',') + ']'; } catch (e) {} } else if (json && json.type) { resume = json.type + ' ' + JSON.stringify(json).slice(0, 200); } cap('evt', resume); return g.apply(this, arguments); }; window.__syncEvt.__espion = true; }
  return true; })()`, 8); };

/* Reconnecte le pilotage d'une appli si son WebView a ete gelee ou tuee en arriere-plan. */
/* Toute relance effective est comptee : si elle survient dans une fenetre de preuve
   (partage/live, concurrence, revocation), la phase est marquee NON PROUVEE au titre
   de la continuite — jamais verte par grace d'une relance (consigne du parent). */
let relances = 0;
async function vivant(cli, pkg, port) {
  if (cli) { const v = await cli.evDouce('1+1', 6); if (v === 2) return cli; console.log('note: ' + pkg + ' ne repondait plus, reconnexion du pilotage'); }
  try { cli && cli.close(); } catch (e) { }
  avantPlan(pkg); await sleep(3);
  relances++;
  console.log('note: RELANCE de ' + pkg + ' — les fenetres de preuve ouvertes seront marquee(es) non prouvee(s)');
  return cdpPour(pkg, port, false);
}
/* Capture d'ecran reelle du premier plan (artefact e2e-out). */
const shb = c => execSync(c, { maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000, shell: '/bin/bash' });
async function shot(nom, pkg) {
  avantPlan(pkg); await sleep(2);
  fs.writeFileSync('e2e-out/' + nom, shb('adb exec-out screencap -p'));
  console.log('ok: capture ' + nom);
}

const etatVide = { v: 1, tours: [] };
const etatA = {
  v: 1, tours: [{
    id: 'w1', name: 'Taches', theme: 0, icon: 'home', cases: 7, mode: 'hasard', palV: 2,
    people: [{ id: 'p1', name: 'Admin', color: '#e76f51' }, { id: 'p2', name: 'Bob', color: '#2a9d8f' }],
    tasks: [{ id: 'k1', name: 'Vaisselle', color: '#e9c46a', icon: 'home' }],
    plan: null, opened: {}, history: []
  }]
};

async function semer(c, etat_) {
  await c.ev(`localStorage.setItem('akiletour.v1', ${J(JSON.stringify(etat_))}); localStorage.setItem('akiletour.v1.ts', String(Date.now())); location.reload(); true`);
  await sleep(4);
}
const aller = (c, vue, id) => c.ev(`document.getElementById('dlg').innerHTML=''; window.__akApp.go(${J(vue)}${id ? ',' + J(id) : ''}); true`);
const CASE = n => `(function(){var e=document.querySelector('.case[data-i="${n}"]');if(!e)return 'absent:case ${n}';e.click();return true})()`;
const HIST = `JSON.stringify((window.__akApp.getState().tours[0]||{}).history||[])`;
const NBHIST = `((window.__akApp.getState().tours[0]||{}).history||[]).length`;
const OUVERTS = `JSON.stringify((window.__akApp.getState().tours[0]||{}).opened||{})`;

let cA = null, cB = null;

/* Diagnostic d'echec : ecrans reels des deux applis, capture, logcat. */
async function diag() {
  try { fs.writeFileSync('e2e-out/echec.png', shb('adb exec-out screencap -p')); } catch (e) { }
  for (const [nom, cli] of [['A', cA], ['B', cB]]) {
    if (!cli) continue;
    try { const t = await cli.evDouce(`document.body.innerText`, 10); console.log('diag ' + nom + ' : ' + JSON.stringify(String(t === undefined ? '<muet>' : t).slice(0, 800))); } catch (e) { console.log('diag ' + nom + ' illisible'); }
    try { const l = await cli.evDouce(`JSON.stringify((window.__synclog||[]).slice(-14))`, 8); console.log('diag ' + nom + ' synclog : ' + String(l === undefined ? '<muet>' : l).slice(0, 2400)); } catch (e) { }
    try { const s = await cli.evDouce(`(function(){var t=(window.__akApp&&__akApp.getState().tours||[])[0]||{};return JSON.stringify({hist:t.history,opened:t.opened,sync:t.sync,actif:!!(window.AkSync&&AkSync.actif&&AkSync.actif())})})()`, 8); console.log('diag ' + nom + ' etat : ' + String(s === undefined ? '<muet>' : s).slice(0, 1600)); } catch (e) { }
    try { const p = await cli.evDouce(`JSON.stringify({ espionEvt: !!(window.__syncEvt && window.__syncEvt.__espion), espionRes: !!(window.__syncRes && window.__syncRes.__espion), identite: (function(){ var t = (window.__akApp && __akApp.getState().tours || [])[0] || {}; var o = t.opened && t.opened['2']; var h = (t.history || []).filter(function(x){ return x.n === 2; })[0]; return o && h ? (o === h) : 'sans objet'; })() })`, 8); console.log('diag ' + nom + ' sondes : ' + p); } catch (e) { }
    try { const j = await cli.evDouce(`window.__bancJeton || '<absent>'`, 8); console.log('diag ' + nom + ' jeton page : attendu ' + (jetonsAttendus[nom] || '?') + ', lu ' + j + (j === jetonsAttendus[nom] ? ' (meme page)' : ' (PAGE RENOUVELEE : espion perdu, evenements non journalises possibles)')); } catch (e) { }
  }
  try { console.log('diag crash :\n' + sh('adb logcat -d -b crash | tail -30 || true')); } catch (e) { }
  try { console.log('diag logcat :\n' + sh("adb logcat -d | grep -iE 'akiletour|firebase|firestore|AndroidRuntime|SyncBridge|grpc' | tail -60 || true")); } catch (e) { }
  try { console.log('diag pidof : ' + sh('adb shell pidof ' + PKGA + ' ; adb shell pidof ' + PKGB + ' || true')); } catch (e) { }
  /* Processus disparu sans entree au tampon crash : le tampon SYSTEME dit qui l'a tue
     (lowmemorykiller / am_kill / am_proc_died / ANR). Et la pression memoire reelle. */
  try { console.log('diag systeme (tueries) :\n' + sh("adb logcat -d -b system -t 800 | grep -iE 'lowmemory|lmk|am_kill|am_proc_died|killed|ANR in|Out of memory' | tail -40 || true")); } catch (e) { }
  try { console.log('diag meminfo :\n' + sh("adb shell cat /proc/meminfo | head -6 || true")); } catch (e) { }
  try { console.log('diag oom :\n' + sh("for p in " + PKGA + " " + PKGB + "; do pid=$(adb shell pidof $p || true); if [ -n \"$pid\" ]; then echo \"$p pid=$pid oom_adj=$(adb shell cat /proc/$pid/oom_adj 2>/dev/null) oom_score=$(adb shell cat /proc/$pid/oom_score 2>/dev/null)\"; else echo \"$p ABSENT\"; fi; done")); } catch (e) { }
  // Gels WebView : distinguer boucle active (applicatif) et renderer bloqué à l'arrêt (environnement).
  try { console.log('diag top :\n' + sh('adb shell top -b -n 2 -d 2 -m 15 | grep -E "akiletour|PID|zygote" || true')); } catch (e) { }
  try { console.log('diag etats :\n' + sh("adb shell ps -A -o PID,STAT,NAME | grep -E 'akiletour|webview' || true")); } catch (e) { }
  // Piles du fil principal : l'APK est deboguable, run-as peut signaler le processus (SIGQUIT -> vidage ART).
  try {
    for (const P of [PKGA, PKGB]) {
      const pid = sh('adb shell pidof ' + P + ' || true').trim();
      if (pid) sh('adb shell run-as ' + P + ' kill -3 ' + pid + ' 2>/dev/null || true');
    }
    sh('sleep 3 || true');
    console.log('diag piles (tentative) :\n' + sh('adb shell cat /data/anr/traces.txt 2>/dev/null | tail -120 || true'));
  } catch (e) { }
}

(async () => {
  if (!fs.existsSync(APKA)) arret('APK A absent : ' + APKA);
  if (!fs.existsSync(APKB)) arret('APK B absent : ' + APKB);
  reglesOrig = fs.readFileSync(REGLES, 'utf8');
  sh('adb wait-for-device'); sh('adb logcat -c');
  sh(`adb install -r ${APKA}`); sh(`adb install -r ${APKB}`);
  sh('adb shell pm clear ' + PKGA); sh('adb shell pm clear ' + PKGB);

  /* ---- Amorcage des deux telephones ---- */
  avantPlan(PKGA); await sleep(8);
  cA = await cdpPour(PKGA, 9222, true);
  await semer(cA, etatA); cA.close();
  avantPlan(PKGB); await sleep(8);
  cB = await cdpPour(PKGB, 9223, true);
  await semer(cB, etatVide); cB.close();

  /* ---- A : creation guidee du groupe ---- */
  avantPlan(PKGA); await sleep(2);
  cA = await cdpPour(PKGA, 9222, true);
  await instrumenter(cA, 'A');
  await attend(cA, `${corps}.includes('Taches')`, 'roue « Taches » visible');
  ok(true, 'A : roue locale « Taches » affichee');
  await clic(cA, clicSel('[data-act="sync"]'), 'Synchronisation');
  await attend(cA, `${corps}.includes('Créer un groupe')`, 'ecran synchro');
  await clic(cA, clicSel('[data-act="sycreer"]'), 'Creer un groupe');
  await attend(cA, `${corps}.includes('Projet déjà prêt')`, 'dialogue du choix du cas');
  await clic(cA, clicDlg('Projet déjà prêt'), 'projet deja pret');
  await attend(cA, `${corps}.includes('3 valeurs')`, 'etape des 3 valeurs');
  await clic(cA, clicDlg('Suivant'), 'vers la configuration');
  await attend(cA, `!!document.querySelector('#sy-cfg')`, 'dialogue de creation');
  ok((await cA.ev(champ('#sy-cfg', 'projectId=demo-akiletour apiKey=fake appId=1:1:android:demo'))) === true, 'A : configuration emulateur collee (demo-akiletour -> emulateur local)');
  await clic(cA, clicDlg('Vérifier et continuer'), 'vers nom du groupe');
  await attend(cA, `!!document.querySelector('#sy-nomg')`, 'etape nom du groupe');
  ok((await cA.ev(champ('#sy-nomg', 'Famille'))) === true
    && (await cA.ev(champ('#sy-nomm', 'Admin'))) === true, 'A : nom du groupe et prenom');
  await clic(cA, clicDlg('Suivant'), 'vers les regles');
  await attend(cA, `!!document.querySelector('#sy-rules')`, 'dialogue des regles');
  const reglesGen = await cA.ev(valChamp('#sy-rules'));
  ok(typeof reglesGen === 'string' && reglesGen.indexOf('rules_version') === 0, 'A : regles generees par le guide');
  const mcode = reglesGen.match(/code == '([^']+)'/);
  ok(!!mcode && mcode[1].length === 20, 'A : code d\'installation genere dans les regles');
  fs.writeFileSync(REGLES, reglesGen);
  console.log('ok: regles generees injectees dans l\'emulateur (rechargement a chaud)');
  await sleep(6);
  await clic(cA, clicDlg('Règles publiées'), 'tester et creer');
  await attend(cA, `(window.AkSync && AkSync.actif())`, 'groupe cree et synchro active', 60);
  ok(true, 'A : groupe « Famille » cree, synchro active (auth anonyme + ecritures reussies)');
  const uidA = await cA.ev(`window.AkSync && AkSync.uid ? AkSync.uid() : ''`);
  const uidANat = await cA.ev(`window.AndroidSync && AndroidSync.uid ? AndroidSync.uid() : ''`);
  console.log('preuve uid A : cache=' + uidA + ' natif=' + uidANat);
  ok(typeof uidA === 'string' && uidA.length > 0, 'A : identite d\'installation lisible (uid d\'authentification)');
  ok(uidANat === uidA, 'A : uid natif et uid cache concordent');
  await shot('01-groupe-cree.png', PKGA);
  await clic(cA, clicSel('[data-act="syinviter"]'), 'Inviter un proche');
  await attend(cA, `!!document.querySelector('#sy-invt') && document.querySelector('#sy-invt').value.length > 30`, 'invitation generee', 60);
  const invitation = await cA.ev(valChamp('#sy-invt'));
  ok(typeof invitation === 'string' && invitation.indexOf('akiletour-sync:') >= 0, 'A : bloc d\'invitation obtenu');
  ok((await cA.ev(`!!document.querySelector('.dlg img[alt^="QR"]')`)) === true, 'A : QR de l\'invitation affiche dans le dialogue');
  await shot('02-invitation-qr.png', PKGA);

  /* ---- B : rejoint avec le bloc, A restant ouvert ---- */
  avantPlan(PKGB); await sleep(2);
  cB = await cdpPour(PKGB, 9223, true);
  await instrumenter(cB, 'B');
  await clic(cB, clicSel('[data-act="sync"]'), 'Synchronisation (B)');
  await attend(cB, `${corps}.includes('Rejoindre')`, 'ecran synchro (B)');
  await clic(cB, clicSel('[data-act="syrejoindre"]'), 'Rejoindre un groupe');
  await attend(cB, `!!document.querySelector('#sy-inv')`, 'dialogue rejoindre');
  ok((await cB.ev(champ('#sy-inv', invitation))) === true && (await cB.ev(champ('#sy-nomm', 'Bob'))) === true, 'B : invitation et prenom saisis');
  await clic(cB, clicDlg('Rejoindre'), 'Rejoindre');
  await attend(cB, `(window.AkSync && AkSync.actif())`, 'B membre du groupe', 60);
  ok(true, 'B : inscription acceptee (invitation consommee cote serveur)');
  const uidB = await cB.ev(`window.AkSync && AkSync.uid ? AkSync.uid() : ''`);
  const uidBNat = await cB.ev(`window.AndroidSync && AndroidSync.uid ? AndroidSync.uid() : ''`);
  console.log('preuve uid B : cache=' + uidB + ' natif=' + uidBNat);
  ok(typeof uidB === 'string' && uidB.length > 0, 'B : identite d\'installation lisible (uid d\'authentification)');
  ok(uidBNat === uidB, 'B : uid natif et uid cache concordent');
  ok(uidA !== uidB, 'les deux installations ont des identites distinctes');
  await aller(cB, 'home');

  /* ---- A : le nouveau membre apparait (actualisation prevue), partage de la roue ---- */
  const relF1 = relances;
  cA = await vivant(cA, PKGA, 9222);
  await instrumenter(cA, 'A');
  await aller(cA, 'home');
  await clic(cA, clicSel('[data-act="sync"]'), 'Synchronisation');
  await clic(cA, clicSel('[data-act="symembres"]'), 'Actualiser les membres');
  await attend(cA, `${corps}.includes('Bob')`, 'membre Bob visible chez A', 60);
  ok(true, 'A : Bob apparait dans les membres du groupe');
  await shot('03-membres.png', PKGA);
  await aller(cA, 'home');
  await clic(cA, clicSel('[data-act="open"]'), 'ouvrir « Taches »');
  await attend(cA, `${corps}.includes('Réglages')`, 'calendrier de la roue');
  await clic(cA, clicSel('[data-act="edit"]'), 'Reglages');
  await attend(cA, `${corps}.includes('Partage avec le groupe')`, 'section de partage');
  ok((await cA.ev(`!!document.querySelector('[data-sym]')`)) === true, 'A : Bob coche parmi les destinataires');
  await clic(cA, clicSel('[data-act="sypartager"]'), 'Partager cette roue');
  await attend(cA, `(function(){var t=window.__akApp.getState().tours[0];return !!(t && t.sync && t.sync.roue)})()`, 'roue partagee', 90);
  ok(true, 'A : roue « Taches » partagee dans le groupe (creation + acces + annonces)');

  /* ---- B : la roue arrive EN DIRECT, accueil reste ouvert depuis l'inscription ---- */
  if ((await cB.evDouce('1+1', 6)) !== 2) arret('harnais : la WebView de B a ete gelee ou tuee en arriere-plan pendant le partage (ecoute live non mesurable sur ce run)');
  await attend(cB, `(window.__akApp.getState().tours.length === 1 && !!window.__akApp.getState().tours[0].sync)`, 'roue recue en direct chez B', 90);
  ok(true, 'B : la roue partagee par A arrive en direct, sans relance ni geste (ecoute native)');
  await attend(cB, `${corps}.includes('Taches')`, 'accueil de B repeint en direct', 30);
  ok(true, 'B : l\'ecran ouvert reflete la roue nouvelle (rendu en direct)');
  await shot('04-b-accueil-roue.png', PKGB);
  ok(relances === relF1, 'continuite de la phase de partage : aucune relance dans la fenetre (sinon reception en direct non prouvee)');

  /* ---- Conflit : A et B ouvrent la MEME case et valident en meme temps ---- */
  const relF2 = relances;
  cA = await vivant(cA, PKGA, 9222);
  await instrumenter(cA, 'A');
  await aller(cA, 'cal', (await cA.ev(`window.__akApp.getState().tours[0].id`)));
  await attend(cA, `!!document.querySelector('.case[data-i="0"]')`, 'calendrier A');
  await clic(cA, CASE(0), 'case 1 (A)');
  await attend(cA, `${corps}.includes('Valider ce tour')`, 'case 1 ouverte chez A');
  await aller(cB, 'cal', (await cB.ev(`window.__akApp.getState().tours[0].id`)));
  await attend(cB, `!!document.querySelector('.case[data-i="0"]')`, 'calendrier B');
  await clic(cB, CASE(0), 'case 1 (B)');
  await attend(cB, `${corps}.includes('Valider ce tour')`, 'case 1 ouverte chez B');
  await Promise.all([
    clic(cA, clicSel('[data-act="valid"]'), 'Valider ce tour (A)'),
    clic(cB, clicSel('[data-act="valid"]'), 'Valider ce tour (B)')
  ]);
  await attend(cA, `${NBHIST} === 1`, 'historique A = 1 tour', 90);
  await attend(cB, `${NBHIST} === 1`, 'historique B = 1 tour', 90);
  const hA = await cA.ev(HIST), hB = await cB.ev(HIST);
  /* L'assertion métier porte sur le CONTENU des historiques, pas sur l'ordre de sérialisation
     des clés : la copie adoptée transite par Firestore/Java, qui ne conserve pas l'ordre
     d'insertion. Comparaison canonique (clés triées récursivement), preuves imprimées au vert. */
  const { canon } = require('./canonique.js');
  if (hA !== hB && canon(hA) === canon(hB)) console.log('note: historiques identiques au contenu, ordre des clés seul différent (transit Firestore)');
  ok(canon(hA) === canon(hB), 'conflit : un seul tour retenu, historiques identiques des deux cotes (premier gagnant)');
  console.log('preuve hA : ' + String(hA).slice(0, 500));
  console.log('preuve hB : ' + String(hB).slice(0, 500));
  const oA = await cA.ev(OUVERTS), oB = await cB.ev(OUVERTS);
  ok(canon(oA) === canon(oB), 'conflit : le perdant a adopte le resultat officiel (cases ouvertes identiques)');
  const auteur = (await cA.ev(`(window.__akApp.getState().tours[0].history[0]||{}).auteur || ''`));
  console.log('preuve auteur du tour retenu : ' + auteur + ' (attendu : uid A ou uid B ci-dessus)');
  ok(auteur === uidA || auteur === uidB, 'conflit : le tour retenu est signe par son auteur (' + (auteur === uidA ? 'A' : 'B') + ', verifie contre les identites d\'installation)');

  /* Le flux de validation du perdant (transaction refusee puis adoption) peut rester en vol
     plusieurs secondes apres les assertions d'historique (ecoute plus rapide) : attendre
     qu'il ait navigue au calendrier avant de poursuivre. */
  await attend(cB, `!!document.querySelector('.case[data-i="1"]')`, 'calendrier B (flux de validation termine)', 90);

  const mesureDelai = c => c.ev(`JSON.stringify((window.__synclog||[]).filter(function(e){ return (e.k === 'app' && e.j.indexOf('valider') === 0) || (e.k === 'res' && e.j.indexOf('\"ok\":false') >= 0); }))`);
  console.log('mesure reponses tardives A : ' + await mesureDelai(cA));
  console.log('mesure reponses tardives B : ' + await mesureDelai(cB));

  /* Attribution exacte : le document officiel est relu COTE SERVEUR (REST de l'emulateur).
     Son auteur est, par construction du pont (auteur = uid du redacteur, impose par les
     regles), l'uid du client dont la validation a reellement gagne ; l'auteur conserve
     dans les deux historiques doit lui etre egal. */
  const gid = await cA.ev(`window.AkSync._etat().groupe.id`);
  const rid = await cA.ev(`window.__akApp.getState().tours[0].sync.roue`);
  const urlDoc = 'http://127.0.0.1:18080/v1/projects/demo-akiletour/databases/(default)/documents/groupes/' + gid + '/roues/' + rid + '/tours/0';
  /* Bearer owner : convention de la suite d'emulateurs — lecture administrative, les regles
     ne s'appliquent pas (leur refus aux non-membres est prouve ailleurs par les flux app). */
  const repDoc = await fetch(urlDoc, { headers: { Authorization: 'Bearer owner' } });
  const txtDoc = await repDoc.text();
  if (!repDoc.ok) throw new Error('lecture du document officiel impossible : ' + repDoc.status + ' ' + txtDoc.slice(0, 120) + ' (url: ' + urlDoc + ')');
  const docOff = JSON.parse(txtDoc);
  const auteurServeur = docOff.fields && docOff.fields.auteur && docOff.fields.auteur.stringValue || '';
  console.log('preuve document officiel (serveur) : auteur=' + auteurServeur + ' ; uid gagnant attendu parmi A/B ci-dessus');
  ok(auteurServeur.length > 0, 'conflit : le document officiel existe cote serveur et est signe');
  ok(auteur === auteurServeur, 'conflit : l\'auteur conserve dans les historiques est celui du document officiel');
  ok(auteurServeur === uidA || auteurServeur === uidB, 'conflit : le gagnant reel (auteur du document officiel) est bien l\'un des deux clients (' + (auteurServeur === uidA ? 'A' : 'B') + ')');

  /* ---- Ecoute live, calendrier ouvert chez A : B valide une autre case ---- */
  await aller(cA, 'cal', (await cA.ev(`window.__akApp.getState().tours[0].id`)));
  await attend(cA, `!!document.querySelector('.case[data-i="1"]')`, 'calendrier A (case 2)');
  await clic(cB, CASE(1), 'case 2 (B)');
  await attend(cB, `${corps}.includes('Valider ce tour')`, 'case 2 ouverte chez B');
  await clic(cB, clicSel('[data-act="valid"]'), 'Valider ce tour (B, seul)');
  await attend(cB, `${NBHIST} === 2`, 'historique B = 2 tours', 90);
  ok(true, 'B : second tour valide');
  await attend(cA, `${NBHIST} === 2`, 'historique A = 2 tours (recu en direct)', 90);
  ok(true, 'A : le tour de B arrive en direct, calendrier reste ouvert, sans relance');
  ok(relances === relF2, 'continuite de la phase de concurrence : aucune relance dans la fenetre (sinon receptions en direct non prouvees)');
  const auteur2 = (await cA.ev(`(window.__akApp.getState().tours[0].history[1]||{}).auteur || ''`));
  ok(auteur2 === uidB, 'le second tour (valide par B seul) est signe exactement de l\'uid de B');
  await attend(cB, `!!document.querySelector('.case[data-i="2"]')`, 'calendrier B apres son second tour (flux termine)', 90);
  await shot('05-a-calendrier-direct.png', PKGA);

  /* ---- Hors ligne : B valide sans reseau ; l'ecriture part en file LOCALE. Garanties
     assertees, pas un toast seul : passage en file prouve (espion), ABSENCE SUR LE SERVEUR
     pendant la coupure (relecture administrative), persistance de la file a travers la
     MORT DU PROCESSUS avant le retour du reseau, puis confirmation SERVEUR a la
     reconnexion, et convergence sans doublon. Tant que le serveur ne confirme pas, le
     tour n'est presente que comme « mis en file », jamais comme synchronise.
     Coupure REELLE de l'emulateur (wifi + donnees) : les ecoutes des deux clients
     tombent, leur retablissement fait partie de la qualification. ---- */
  const urlTour3 = () => 'http://127.0.0.1:18080/v1/projects/demo-akiletour/databases/(default)/documents/groupes/' + gid + '/roues/' + rid + '/tours/2';
  sh('adb shell svc wifi disable; adb shell svc data disable');
  console.log('note: reseau de l\'emulateur coupe (wifi + donnees mobiles)');
  await aller(cB, 'cal', (await cB.ev(`window.__akApp.getState().tours[0].id`)));
  await attend(cB, `!!document.querySelector('.case[data-i="2"]')`, 'calendrier B (case 3, hors ligne)');
  await clic(cB, CASE(2), 'case 3 (B, hors ligne)');
  await attend(cB, `${corps}.includes('Valider ce tour')`, 'case 3 ouverte chez B (hors ligne)');
  await clic(cB, clicSel('[data-act="valid"]'), 'Valider ce tour (B, hors ligne)');
  await attend(cB, `${corps}.includes('synchronisé au retour du réseau')`, 'toast « synchronise au retour du reseau » visible', 120);
  ok(true, 'hors ligne : le message « synchronise au retour du reseau » est visible (signal utilisateur)');
  await attend(cB, `${NBHIST} === 3`, 'tour valide localement chez B (ecriture en file)', 120);
  ok(true, 'hors ligne : B valide localement, sans plantage ni blocage (transaction en echec, ecriture mise en file)');
  /* Marqueur d'attente durable, fonde sur hasPendingWrites du snapshot (metadonnee
     reelle) : pose a la validation, conserve par l echo local non confirme, leve
     seulement quand le serveur confirme. Asserte ici, apres reprise, et a la fin. */
  ok((await cB.ev(`(window.__akApp.getState().tours[0].history[2]||{}).syncAttente === true`)) === true, 'hors ligne : le tour non confirme porte le marqueur d\'attente (metadonnee hasPendingWrites)');
  ok((await cB.ev(`!!document.querySelector('.case[data-i="2"].attente')`)) === true, 'hors ligne : la case 3 porte le marqueur visible « attente » au calendrier (pas encore confirmee par le groupe)');
  ok((await cB.ev(`(window.__synclog||[]).some(function(e){ return e.k === 'res' && e.j.indexOf('"file":true') >= 0; })`)) === true, 'hors ligne : l\'ecriture est passee par la file hors ligne (journal espion, file:true)');
  await shot('07-horsligne-attente.png', PKGB);
  const repAbsent = await fetch(urlTour3(), { headers: { Authorization: 'Bearer owner' } });
  ok(repAbsent.status === 404, 'hors ligne : le tour est ABSENT du serveur pendant la coupure (relecture administrative, ' + repAbsent.status + ') — il n\'est pas presente comme synchronise');
  await sleep(15);
  ok((await cA.ev(NBHIST)) === 2, 'hors ligne : A ne recoit rien tant que le reseau est coupe (15 s d\'observation)');

  /* Persistance de la file : le processus de B meurt AVANT le retour du reseau. */
  sh('adb shell am force-stop ' + PKGB);
  await sleep(2);
  try { cB.close(); } catch (e) { }
  avantPlan(PKGB); await sleep(8);
  cB = await cdpPour(PKGB, 9223, true);
  await instrumenter(cB, 'B');
  ok((await cB.ev(NBHIST)) === 3, 'hors ligne : le tour mis en file est conserve localement apres la mort du processus (reseau toujours coupe)');
  ok((await cB.ev(`(window.__akApp.getState().tours[0].history[2]||{}).syncAttente === true`)) === true, 'hors ligne : le marqueur d\'attente survit a la mort du processus (file persistee)');
  await aller(cB, 'cal', (await cB.ev(`window.__akApp.getState().tours[0].id`)));
  ok((await cB.ev(`!!document.querySelector('.case[data-i="2"].attente')`)) === true, 'hors ligne : le marqueur visible « attente » est toujours la apres la reprise (reseau coupe)');
  ok((await cB.ev(`window.AkSync && AkSync.actif ? AkSync.actif() : false`)) === true, 'hors ligne : synchro reactivee d\'elle-meme apres la mort du processus, reseau toujours coupe');

  sh('adb shell svc wifi enable; adb shell svc data enable');
  console.log('note: reseau retabli (apres la mort et la relance du processus de B)');
  /* Confirmation SERVEUR, pas un echo local : la file ayant survecu a la mort du
     processus est poussee et confirmee cote serveur. */
  let docServ = null;
  for (let i = 0; i < 60 && !docServ; i++) {
    const r = await fetch(urlTour3(), { headers: { Authorization: 'Bearer owner' } });
    if (r.ok) { docServ = await r.json(); break; }
    await sleep(3);
  }
  ok(!!docServ, 'hors ligne : au retour du reseau, l\'ecriture en file (ayant survecu a la mort du processus) est confirmee COTE SERVEUR');
  const auteurServ3 = docServ && docServ.fields && docServ.fields.auteur && docServ.fields.auteur.stringValue || '';
  console.log('preuve document serveur du tour 3 : auteur=' + auteurServ3);
  ok(auteurServ3 === uidB, 'hors ligne : le document confirme cote serveur est signe de l\'uid de B');
  await attend(cA, `${NBHIST} === 3`, 'tour hors ligne recu chez A au retour du reseau', 180);
  ok(true, 'hors ligne : au retour du reseau, A recoit le tour confirme (ecoute retablie d\'elle-meme)');
  console.log('note: journal espion A au moment de la reception : ' + String(await cA.ev(`JSON.stringify((window.__synclog||[]).filter(function(e){ return e.k === 'evt'; }).slice(-6))`)).slice(0, 800));
  console.log('note: journal espion B au moment de la reception : ' + String(await cB.ev(`JSON.stringify((window.__synclog||[]).slice(-8))`)).slice(0, 800));
  /* Fin de l\'attente au bon moment, AVANT la comparaison finale : l\'echo confirme de B
     (changement de metadonnee seule, aucune autre ecriture) peut arriver apres celui de A. */
  await attend(cB, `(window.__akApp.getState().tours[0].history[2]||{}).syncAttente !== true`, 'marqueur d\'attente leve apres confirmation serveur', 120);
  ok(true, 'hors ligne : le marqueur d\'attente disparait quand le serveur confirme (echo confirme, hasPendingWrites faux, changement de metadonnee seule)');
  const hAhl = await cA.ev(`JSON.stringify(window.__akApp.getState().tours[0].history)`);
  const hBhl = await cB.ev(`JSON.stringify(window.__akApp.getState().tours[0].history)`);
  console.log('preuve hors ligne hA : ' + String(hAhl).slice(0, 400));
  console.log('preuve hors ligne hB : ' + String(hBhl).slice(0, 400));
  ok(canon(hAhl) === canon(hBhl), 'hors ligne : historiques identiques au contenu apres confirmation serveur (aucun doublon de la file)');
  ok((await cA.ev(`(window.__akApp.getState().tours[0].history[2]||{}).auteur || ''`)) === uidB, 'hors ligne : le tour recu par A est signe de l\'uid de B');
  await aller(cB, 'cal', (await cB.ev(`window.__akApp.getState().tours[0].id`)));
  ok((await cB.ev(`!document.querySelector('.case[data-i="2"].attente')`)) === true, 'hors ligne : le marqueur visible « attente » a disparu du calendrier apres confirmation');
  await shot('08-horsligne-retabli.png', PKGB);

  /* ---- Reprise apres mort de processus : B est tue puis relance ; la synchro doit
     reprendre d'elle-meme (configuration conservee, ecoutes retablies, meme identite).
     Comportement DISTINCT de la continuite : il ne prouve pas que la synchro est restee
     active, il prouve qu'elle revient sans intervention apres une mort. ---- */
  sh('adb shell am force-stop ' + PKGB);
  await sleep(2);
  try { cB.close(); } catch (e) { }
  avantPlan(PKGB); await sleep(8);
  cB = await cdpPour(PKGB, 9223, true);
  await instrumenter(cB, 'B');
  ok((await cB.ev(`window.AkSync && AkSync.actif ? AkSync.actif() : false`)) === true, 'reprise : synchro reactivee d\'elle-meme apres la mort du processus (configuration conservee)');
  const uidB3 = await cB.ev(`window.AkSync && AkSync.uid ? AkSync.uid() : ''`);
  console.log('preuve uid B apres reprise : ' + uidB3);
  ok(uidB3 === uidB, 'reprise : meme identite d\'installation apres la mort du processus (aucune reauthentification)');
  await aller(cA, 'cal', (await cA.ev(`window.__akApp.getState().tours[0].id`)));
  await attend(cA, `!!document.querySelector('.case[data-i="3"]')`, 'calendrier A (case 4)');
  await clic(cA, CASE(3), 'case 4 (A)');
  await attend(cA, `${corps}.includes('Valider ce tour')`, 'case 4 ouverte chez A');
  await clic(cA, clicSel('[data-act="valid"]'), 'Valider ce tour (A, case 4)');
  await attend(cA, `${NBHIST} === 4`, 'historique A = 4 tours', 90);
  ok(true, 'A : quatrieme tour valide apres la reprise de B');
  await attend(cB, `${NBHIST} === 4`, 'tour recu en direct chez B apres sa reprise', 120);
  ok(true, 'reprise : B recoit en direct le tour suivant, sans geste (ecoutes retablies apres mort du processus)');

  /* ---- Revocation : A (organisateur) retire B du groupe ---- */
  const relF3 = relances;
  cA = await vivant(cA, PKGA, 9222);
  await instrumenter(cA, 'A');
  await aller(cA, 'home');
  await clic(cA, clicSel('[data-act="sync"]'), 'Synchronisation');
  await clic(cA, clicSel('[data-act="symembres"]'), 'Actualiser les membres');
  await attend(cA, `!!document.querySelector('[data-act="syexclure"]')`, 'bouton Retirer present');
  await clic(cA, clicSel('[data-act="syexclure"]'), 'Retirer Bob');
  await attend(cA, `!!document.querySelector('.dlg [data-dlg="1"]')`, 'confirmation de retrait');
  await clic(cA, clicSel('.dlg [data-dlg="1"]'), 'confirmer le retrait');
  await attend(cA, `${corps}.includes('Membre retiré') || !${corps}.includes('Bob')`, 'Bob retire de la liste', 60);
  ok(true, 'A : Bob retire du groupe (revocation)');

  /* ---- B, toujours ouvert : tente de valider -> refus visible, donnees conservees ---- */
  if ((await cB.evDouce('1+1', 6)) !== 2) arret('harnais : la WebView de B a ete gelee ou tuee en arriere-plan pendant la revocation (refus en direct non mesurable sur ce run)');
  await sleep(3);
  await aller(cB, 'cal', (await cB.ev(`window.__akApp.getState().tours[0].id`)));
  await attend(cB, `!!document.querySelector('.case[data-i="4"]')`, 'calendrier B (case 5)');
  await clic(cB, CASE(4), 'case 5 (B)');
  await attend(cB, `${corps}.includes('Valider ce tour')`, 'case 5 ouverte chez B');
  await clic(cB, clicSel('[data-act="valid"]'), 'Valider ce tour (B, exclu)');
  await attend(cB, `(function(){var t=window.__akApp.getState().tours[0];return !!(t && t.sync && t.sync.retire)})()`, 'roue marquee hors synchro chez B', 90);
  ok(true, 'B : ecriture refusee apres exclusion, roue marquee hors synchro (visible)');
  ok((await cB.ev(NBHIST)) === 4, 'B : historique local intact apres le refus (4 tours, rien perdu)');
  ok((await cB.ev(`window.__akApp.getState().tours.length`)) === 1, 'B : la roue continue en local');
  await shot('06-b-exclu-local.png', PKGB);

  /* ---- A valide la case 3 : B ne recoit plus rien ---- */
  await aller(cA, 'cal', (await cA.ev(`window.__akApp.getState().tours[0].id`)));
  await attend(cA, `!!document.querySelector('.case[data-i="4"]')`, 'calendrier A (case 5)');
  await clic(cA, CASE(4), 'case 5 (A)');
  await attend(cA, `${corps}.includes('Valider ce tour')`, 'case 5 ouverte chez A');
  await clic(cA, clicSel('[data-act="valid"]'), 'Valider ce tour (A)');
  await attend(cA, `${NBHIST} === 5`, 'historique A = 5 tours', 90);
  ok(true, 'A : cinquieme tour valide apres exclusion de B');
  await sleep(15);
  ok((await cB.ev(NBHIST)) === 4, 'B : plus aucune reception apres exclusion (15 s d\'observation)');
  ok(relances === relF3, 'continuite de la phase de revocation : aucune relance dans la fenetre (sinon phase non prouvee au titre de la continuite)');

  const uidA2 = await cA.ev(`window.AkSync && AkSync.uid ? AkSync.uid() : ''`);
  const uidB2 = await cB.ev(`window.AkSync && AkSync.uid ? AkSync.uid() : ''`);
  const uidA2Nat = await cA.ev(`window.AndroidSync && AndroidSync.uid ? AndroidSync.uid() : ''`);
  const uidB2Nat = await cB.ev(`window.AndroidSync && AndroidSync.uid ? AndroidSync.uid() : ''`);
  console.log('preuve uid en fin de banc — A : cache=' + uidA2 + ' natif=' + uidA2Nat + ' ; B : cache=' + uidB2 + ' natif=' + uidB2Nat);
  ok(uidA2 === uidA && uidB2 === uidB && uidA2Nat === uidA && uidB2Nat === uidB, 'identites d\'installation stables pendant tout le banc, cache ET natif (aucune reauthentification)');

  const crash = sh('adb logcat -d -b crash -s AndroidRuntime:E || true');
  ok(!/FATAL EXCEPTION[^\n]*\n[^\n]*Process: app\.akiletour/.test(crash), 'aucun plantage des deux processus de l\'appli');
  cA.close(); cB.close();
  fs.writeFileSync(REGLES, reglesOrig);
  fini = true; console.log('Sync e2e OK');
})().catch(async e => { try { sh('adb shell svc wifi enable; adb shell svc data enable'); } catch (x) { } await diag(); try { if (reglesOrig) fs.writeFileSync(REGLES, reglesOrig); } catch (x) { } arret(e.stack || e.message); });
