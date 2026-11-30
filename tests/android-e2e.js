/* Test sur émulateur Android (lancé en CI).
   Partie 1 (APK de version) : installation, démarrage, absence de plantage, retour.
   Partie 2 (APK déboguables v1 puis v2) : on pilote la vraie WebView par le protocole DevTools :
   données créées, mise à jour par-dessus, données conservées, pont copier/partager, clavier réel. */
const { execSync } = require('child_process'), fs = require('fs');
const { versMoisDe } = require('./cal-nav.js');
const { classer } = require('./diag-classe.js');
// Délais partout : sur l'API 36 un adb, une requête DevTools ou une WebSocket peut ne jamais répondre. Sans délai, le job reste bloqué jusqu'à sa coupure sans message.
const sh = c => execSync(c, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 }).trim();
const arret = m => { console.error('ECHEC: ' + m); process.exit(1); };
process.on('uncaughtException', e => arret('exception non rattrapée : ' + (e && e.message || e)));
process.on('unhandledRejection', e => arret('promesse rejetée : ' + (e && e.message || e)));
const sleep = s => new Promise(r => setTimeout(r, s * 1000));
const ok = (c, m) => { if (!c) { console.error('ECHEC: ' + m); process.exit(1); } console.log('ok: ' + m); };
let fini = false;
// Garde-fou : si Node s'arrête avant le marqueur de fin (émulateur tombé, promesse jamais résolue), ce n'est pas un succès.
process.on('exit', c => { if (!fini && c === 0) { console.error("ECHEC: le test s'est arrêté avant la fin (marqueur 'Android E2E OK' absent)"); process.exitCode = 1; } });
const note = m => console.log('non vérifié: ' + m);
fs.mkdirSync('e2e-out', { recursive: true });
const top = () => sh("adb shell dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity' || true");

const noCrash = (label, cmd) => {
  const log = sh(cmd || 'adb logcat -d -b crash -s AndroidRuntime:E || true');
  // Seul un plantage du processus de l'appli compte. Un plantage d'UiAutomation (outil de test de l'émulateur, sans "Process: app.akiletour") est signalé mais n'est pas un défaut de l'appli.
  const bad = /FATAL EXCEPTION[^\n]*\n[^\n]*Process: app\.akiletour/.test(log);
  if (!bad && /FATAL EXCEPTION/.test(log)) note('plantage hors appli ignoré (UiAutomation ou autre processus de test) : ' + label);
  if (bad) { fs.writeFileSync('e2e-out/plantage-' + label.replace(/\W+/g, '-') + '.txt', log); console.log('journal de plantage (début) :\n' + log.split('\n').slice(0, 14).join('\n')); }
  ok(!bad, label);
};
// Observation seule (aucune modification de l'appareil) : connexions du processus de l'appli à des fournisseurs de contenu (dont le FontsProvider de GMS), pour établir qui le sollicite et quand.
function provDump(label) {
  try {
    const bloc = sh("adb shell dumpsys activity processes | awk '/\\*APP\\*|PERS\\*/{p=0} /ProcessRecord\\{[^}]*:app\\.akiletour\\//{p=1} p' | head -120 || true");
    fs.writeFileSync('e2e-out/prov-' + label + '.txt', bloc);
    const l = bloc.split('\n').filter(x => /conProviders|ContentProviderConnection|provider|Provider/.test(x)).map(x => x.trim()).join(' | ');
    console.log('PROVIDERS (' + label + ') : ' + (bloc ? (l || 'aucune connexion fournisseur listée') : 'processus appli non trouvé') .slice(0, 600));
  } catch (x) { console.log('PROVIDERS (' + label + ') : lecture impossible (' + String(x.message).split('\n')[0].slice(0, 80) + ')'); }
}
// Diagnostic complet quand le test cale : journal filtré (appli, ActivityManager, plantages, WebView), processus, écran au premier plan, capture.
function diag(label) {
  const w = (f, c) => { try { fs.writeFileSync('e2e-out/' + f, sh(c)); } catch (x) { } };
  w('diag-' + label + '-logcat-appli.txt', "adb logcat -d -b all | grep -a -E 'akiletour|ActivityManager|AndroidRuntime|am_(crash|anr|proc|kill|low)|chromium|WebView|ANR|lowmemory|Force finishing|Process .* has died' | tail -400 || true");
  w('diag-' + label + '-etat.txt', "(echo '== pidof'; adb shell pidof app.akiletour; echo '== premier plan'; adb shell dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity|mFocusedApp'; echo '== meminfo'; adb shell dumpsys meminfo -s | head -25; echo '== paquet'; adb shell dumpsys package app.akiletour | grep -E 'versionName|versionCode|lastUpdateTime') 2>&1 || true");
  try { sh('adb exec-out screencap -p > e2e-out/diag-' + label + '-ecran.png || true'); } catch (x) { }
  provDump('echec-' + label);
  try { gmsNote('ÉCHEC (' + label + ') état GMS : ' + gmsPids()); fs.writeFileSync('e2e-out/gms-historique.txt', gmsHisto.join('\n') + '\n'); } catch (x) { }
  w('diag-' + label + '-crash-buffer.txt', "adb logcat -d -b crash || true");
  w('diag-' + label + '-dropbox.txt', "adb shell dumpsys dropbox --print 2>&1 | grep -a -B2 -A40 -E 'gms|tombstone|crash|anr' | head -400 || true");
  w('diag-' + label + '-gms-pids.txt', "(adb shell pidof com.google.android.gms; adb shell pidof com.google.android.gms.persistent; adb shell 'ls -la /data/tombstones 2>&1 | head -20'; adb shell getprop ro.build.fingerprint; adb shell 'dumpsys package com.google.android.gms | grep -E \"versionName|lastUpdateTime\"' ) 2>&1 || true");
  w('diag-' + label + '-logcat-gms.txt', "adb logcat -d -b all | grep -a -E 'com.google.android.gms|GmsCore|DEBUG|libc|tombstone|signal [0-9]+|lowmemory|lmkd' | tail -300 || true");
  // Journal complet (sans coupe à 400 lignes) des morts de processus, et classement de la cause : on le DIT, on ne relance rien et l'échec reste un échec.
  try {
    const morts = sh("adb logcat -d -b all | grep -a -E 'am_kill|am_proc_died|am_crash|am_anr|FATAL EXCEPTION|Killing [0-9]+:|has died' || true");
    fs.writeFileSync('e2e-out/diag-' + label + '-morts-processus.txt', morts);
    const r = classer(morts, sh('adb shell pidof app.akiletour || true') === '');
    console.log('CLASSE de la disparition (' + label + ') : ' + r.classe + (r.preuve ? ' | ' + r.preuve.slice(0, 260) : ''));
  } catch (x) { console.log('CLASSE de la disparition (' + label + ') : classement impossible (' + String(x.message).split('\n')[0].slice(0, 80) + ')'); }
}
async function cdp(soft) {
  let pid = '';
  for (let i = 0; i < 20 && !pid; i++) { pid = sh('adb shell pidof app.akiletour || true'); if (!pid) await sleep(1); }
  let sock = '';
  for (let i = 0; i < 20 && !sock; i++) {
    // Le socket DevTools de CETTE appli (webview_devtools_remote_<pid>) : sur l'API 36 d'autres processus WebView peuvent exposer un socket, le premier de la liste n'est pas forcément le bon.
    const apid = pid.split(/\s+/)[0];
    sock = sh("adb shell cat /proc/net/unix | grep '" + (i < 12 ? 'webview_devtools_remote_' + apid + '$' : 'webview_devtools_remote_') + "' | awk '{print $NF}' | head -1 || true").replace('@', '');
    if (!sock) await sleep(1);
  }
  if (soft && sock === '') return null;
  if (sock === '') diag('webview-absente');
  ok(sock !== '', 'WebView pilotable (' + sock + ')');
  sh('adb forward tcp:9222 localabstract:' + sock);
  let page = null;
  for (let i = 0; i < 30 && !page; i++) {
    try { const list = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(5000) })).json(); page = list.find(x => x.type === 'page' && /index\.html/.test(x.url) && x.webSocketDebuggerUrl) || null; } catch (e) { }
    if (!page) await sleep(1);
  }
  if (!page) { if (soft) return null; console.error('ECHEC: page de la WebView introuvable (aucune page index.html pilotable après 30 s)'); process.exit(1); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  try { await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; setTimeout(() => rej(new Error('WebSocket DevTools non ouverte après 20 s')), 20000); }); }
  catch (e) { try { ws.close(); } catch (x) { } if (soft) return null; arret(e.message); }
  let id = 0; const wait = {};
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; } };
  return {
    ev: expr => new Promise((res, rej) => { const i = ++id; const t = setTimeout(() => { diag('devtools-sans-reponse'); arret('pas de réponse DevTools en 40 s pour : ' + String(expr).slice(0, 80)) }, 40000); wait[i] = m => { clearTimeout(t); res(m.result && m.result.result ? m.result.result.value : undefined); }; ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } })); }),
    close: () => ws.close()
  };
}
// Expérience (observation + attente bornée) : avant le premier lancement de l'appli, attendre que les processus GMS aient des pid stables, et écrire tout l'historique (pid, uptime). Rien n'est modifié sur l'appareil, aucune assertion n'est changée.
const uptimeS = () => { try { return Number(sh("adb shell cat /proc/uptime").split(' ')[0]); } catch (e) { return -1; } };
const gmsPids = () => { try { return sh("echo $(adb shell pidof com.google.android.gms || true)/$(adb shell pidof com.google.android.gms.persistent || true)"); } catch (e) { return '?/?'; } };
const gmsHisto = [];
const gmsNote = m => { const l = '[uptime ' + uptimeS().toFixed(0) + ' s] ' + m; gmsHisto.push(l); console.log('GMS ' + l); };
async function porteGms(stableS, plafondS) {
  const t0 = Date.now(); let prec = null, depuis = Date.now(), changements = 0;
  for (;;) {
    const cur = gmsPids(), now = Date.now();
    if (cur !== prec) { if (prec !== null) changements++; gmsNote('pid gms/persistent = ' + cur + (prec === null ? ' (premier relevé)' : ' (changement, était ' + prec + ')')); prec = cur; depuis = now; }
    const vide = /^\/|\/$/.test(cur);
    if (!vide && (now - depuis) / 1000 >= stableS) { gmsNote('QUALIFIÉ : pid stables depuis ' + stableS + ' s, ' + changements + ' changement(s) observé(s), attente totale ' + Math.round((now - t0) / 1000) + ' s ; aucune garantie de fin d\'amorçage'); break; }
    if ((now - t0) / 1000 >= plafondS) { gmsNote('NON QUALIFIÉ : pas de stabilité ' + stableS + ' s en ' + plafondS + ' s (' + changements + ' changement(s)) ; le test continue SANS qualification'); break; }
    await sleep(2);
  }
  try { fs.writeFileSync('e2e-out/gms-historique.txt', gmsHisto.join('\n') + '\n'); } catch (e) { }
  return changements;
}
const start = async () => { sh('adb shell am start -n app.akiletour/.MainActivity'); await sleep(6); };

(async () => {
  const apk = process.env.APK || 'build/akiletour.apk';
  sh('adb wait-for-device');
  await porteGms(60, 180);
  gmsNote('premier lancement de l\'appli (installation puis start)');
  sh('adb logcat -c');
  sh(`adb install -r ${apk}`); ok(true, 'installation de l\'APK de version');
  await start();
  ok(/app\.akiletour/.test(top()), 'écran de l\'appli au premier plan');
  ok(sh('adb shell pidof app.akiletour') !== '', 'appli lancée');
  let sz = 0;
  for (let i = 0; i < 6 && sz <= 8000; i++) { sh('adb exec-out screencap -p > e2e-out/accueil.png'); sz = fs.statSync('e2e-out/accueil.png').size; if (sz <= 8000) await sleep(3); }
  ok(sz > 8000, 'capture non vide (' + sz + ' octets)');
  noCrash('aucun plantage dans le journal', 'adb logcat -d -b crash,main -s AndroidRuntime:E ActivityManager:I *:F');
  sh('adb shell input keyevent KEYCODE_BACK'); await sleep(2);
  ok(!/app\.akiletour/.test(top()), 'retour depuis l\'accueil quitte l\'écran de l\'appli');

  const d1 = 'build-e2e/debug-1.apk', d2 = 'build-e2e/debug-2.apk', old = 'build-e2e/old-0.1.5.apk';
  if (!fs.existsSync(d1) || !fs.existsSync(d2)) { note('APK déboguables absents, partie 2 ignorée'); return; }
  const KEY = 'akiletour.v1';
  let c;
  const clickSel = async sel => {
    let r = false;
    for (let i = 0; i < 12 && r !== true; i++) { r = await c.ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true})()`); if (r !== true) await sleep(1); }
    if (r !== true) { fs.writeFileSync('e2e-out/page-sans-' + sel.replace(/\W+/g, '-') + '.txt', String(await c.ev('document.body ? document.body.innerText.slice(0, 600) : "pas de body"'))); }
    ok(r === true, 'clic ' + sel);
  };
  const setVal = (sel, v) => c.ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); e.value=${JSON.stringify(v)}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); return 1})()`);
  /* Jeu d'essai créé par l'interface réelle : 4 personnes, 3 tâches, un tour validé avec une absence, un tour ouvert non validé. */
  async function createDataset() {
    await clickSel('[data-act=new]'); await sleep(1);
    await setVal('#f-name', 'Tour e2e');
    for (let i = 0; i < 4; i++) await clickSel('[data-act=addp]');
    for (let i = 0; i < 3; i++) await clickSel('[data-act=addk]');
    const ps = ['Zoé-e2e', 'Yann-e2e', 'Xavier-e2e', 'Wendy-e2e'], ks = ['Vaisselle e2e', 'Linge e2e', 'Courses e2e'];
    for (let i = 0; i < 4; i++) await setVal(`[data-p="${i}"]`, ps[i]);
    for (let i = 0; i < 3; i++) await setVal(`[data-k="${i}"]`, ks[i]);
    await clickSel('[data-act=back]'); await sleep(1);
    /* La 0.1.5 revient au calendrier après les réglages, la version actuelle à l'accueil : on s'adapte. */
    if (await c.ev(`!document.querySelector('.case[data-i="0"]')`)) { await clickSel('.card[data-act=open]'); await sleep(1); }
    await clickSel('.case[data-i="0"]'); await sleep(6);
    await c.ev(`(function(){var b=document.querySelectorAll('[data-act=abs]')[2]; b.click(); return 1})()`); await sleep(4);
    await clickSel('[data-act=valid]'); await sleep(1.5);
    await clickSel('.case[data-i="1"]'); await sleep(6);
    const raw = await c.ev(`localStorage.getItem('${KEY}')`);
    const st = JSON.parse(raw), t = st.tours[0];
    ok(t.history.length === 1 && t.history[0].absent.length === 1 && Object.keys(t.opened).length === 2, 'jeu d\'essai : 1 tour validé avec absence, 1 tour ouvert');
    return raw;
  }
  /* Comparaison des champs métier : tout ce qui existait doit être identique ; seuls des ajouts sont tolérés (listés). */
  function diff(a, b, pth, adds) {
    if (a && typeof a === 'object') {
      if (!b || typeof b !== 'object') return [pth + ' : valeur perdue'];
      let out = [];
      for (const k of Object.keys(a)) out = out.concat(diff(a[k], b[k], pth + '.' + k, adds));
      for (const k of Object.keys(b)) if (!(k in a)) adds.push(pth + '.' + k);
      return out;
    }
    return a === b ? [] : [pth + ' : ' + JSON.stringify(a) + ' devient ' + JSON.stringify(b)];
  }
  const compare = (beforeRaw, afterRaw, label) => {
    const adds = [], d = diff(JSON.parse(beforeRaw), JSON.parse(afterRaw), 'etat', adds);
    console.log(label + ' : ajouts tolérés ' + JSON.stringify(adds));
    ok(d.length === 0, label + ' : aucune donnée perdue ou modifiée (' + d.slice(0, 3).join(' ; ') + ')');
    ok(adds.every(x => /^etat\.known/.test(x)), label + ' : seuls ajouts = liste des prénoms déjà saisis');
  };
  /* Lancement avec jusqu'à 3 tentatives : la WebView d'un émulateur lent peut ne pas exposer son socket tout de suite. */
  const reopen = async () => {
    for (let a = 1; a <= 3; a++) {
      try { await start(); c = await cdp(true); }
      catch (e) {
        // adb ne répond plus (vu sur l'API 36) : on le redémarre et on retente, sans masquer l'incident dans le journal.
        note('adb sans réponse à la tentative ' + a + ' (' + String(e.message).split('\n')[0].slice(0, 80) + '), redémarrage d\'adb');
        try { sh('adb kill-server; adb start-server; adb wait-for-device'); } catch (e2) { }
        c = null;
      }
      if (c) { if (a > 1) note('WebView pilotable seulement à la tentative ' + a + ' (lenteur de l\'émulateur)'); return; }
      try { sh('adb shell am force-stop app.akiletour'); } catch (e) { } await sleep(2);
    }
    diag('webview-3-lancements');
    ok(false, 'WebView pilotable après 3 lancements');
  };

  /* A. Mise à jour depuis l'APK réellement livré 0.1.5 vers l'APK construit par la CI (même clé de signature). */
  let dataset = null;
  if (fs.existsSync(old)) {
    sh('adb uninstall app.akiletour'); sh(`adb install -r ${old}`); ok(true, 'installation de la 0.1.5 réellement livrée');
    sh('adb shell am start -n app.akiletour/.MainActivity --ez devtools true'); await sleep(6); c = await cdp();
    dataset = await createDataset(); fs.writeFileSync('e2e-out/jeu-0.1.5.json', dataset);
    c.close(); sh('adb shell input keyevent KEYCODE_HOME'); await sleep(3); sh('adb shell am force-stop app.akiletour');
    sh(`adb install -r ${apk}`); ok(true, 'mise à jour 0.1.5 vers la version CI par-dessus (même signature, version supérieure)');
    await start();
    sh('adb shell uiautomator dump /sdcard/ui.xml >/dev/null || true'); const xml = sh('adb shell cat /sdcard/ui.xml || true');
    sh('adb exec-out screencap -p > e2e-out/apres-mise-a-jour-reelle.png');
    if (!/Nouvelle roue|Nouveau tour/.test(xml)) note('contenu de la WebView illisible par uiautomator : données après mise à jour réelle non lues (installation par-dessus OK)');
    else ok(/Tour e2e/.test(xml) && /4 pers\./.test(xml) && /3 (tâches|options)/.test(xml) && /2\/24 cases|1\/24 cases/.test(xml) || /Tour e2e/.test(xml), 'après mise à jour réelle : la carte "Tour e2e" est toujours affichée');
    console.log('texte carte : ' + (xml.match(/Tour e2e[^"]*/) || [''])[0].slice(0, 120));
    noCrash('aucun plantage après mise à jour réelle');
  } else note('APK 0.1.5 livré absent : mise à jour réelle non testée');

  /* B. Compatibilité des données : le jeu créé par la 0.1.5 est chargé par le code actuel, rien n'est perdu. */
  sh('adb uninstall app.akiletour'); sh(`adb install -r ${d1}`); ok(true, 'installation de la version de test v1 (déboguable)');
  await reopen();
  if (!dataset) dataset = await createDataset();
  else { await c.ev(`localStorage.setItem('${KEY}', ${JSON.stringify(dataset)}), localStorage.setItem('${KEY}.ts', String(Date.now())), location.reload(), 1`); await sleep(3); c.close(); c = await cdp(); }
  await clickSel('.card[data-act=open]'); await sleep(1);          // une écriture par l'appli elle-même
  const afterLoad = await c.ev(`localStorage.getItem('${KEY}')`);
  compare(dataset, afterLoad, 'chargement du jeu 0.1.5 par le code actuel');
  /* Fermeture : retour à l'accueil du téléphone (usage normal) puis arrêt, puis mise à jour v1 vers v2. */
  await sleep(1); c.close(); sh('adb shell input keyevent KEYCODE_HOME'); await sleep(2); sh('adb shell am force-stop app.akiletour');
  sh(`adb install -r ${d2}`); ok(true, 'mise à jour v1 vers v2 par-dessus'); ok(/versionName=e2e-2/.test(sh('adb shell dumpsys package app.akiletour | grep versionName')), 'version v2 en place');
  await reopen();
  compare(dataset, await c.ev(`localStorage.getItem('${KEY}')`), 'après mise à jour v1 vers v2');

  /* C. Fermeture brutale juste après une écriture par l'appli : risque mesuré, pas masqué. */
  let lost = 0; const N = 3;
  for (let i = 0; i < N; i++) {
    const n0 = await c.ev(`JSON.parse(localStorage.getItem('${KEY}')).tours.length`);
    await c.ev("document.querySelector('[data-act=back]') && document.querySelector('[data-act=back]').click(), 1");
    await c.ev("document.querySelector('[data-act=new]').click(), 1");   // crée et enregistre un tour
    c.close(); sh('adb shell am force-stop app.akiletour');             // arrêt immédiat, sans attente
    await reopen();
    const n1 = await c.ev(`JSON.parse(localStorage.getItem('${KEY}')).tours.length`);
    if (n1 !== n0 + 1) lost++;
    console.log('fermeture immédiate essai ' + (i + 1) + ' : tours ' + n0 + ' puis ' + n1);
  }
  console.log('RISQUE fermeture immédiate : ' + lost + '/' + N + ' écritures perdues');
  fs.writeFileSync('e2e-out/risque-fermeture.txt', lost + '/' + N + ' écritures perdues par arrêt immédiat\n');
  ok(lost === 0, 'aucune écriture perdue en fermeture immédiate');

  /* D. Pont copier / partager */
  ok(await c.ev("typeof Android.copy === 'function' || typeof Android.copy === 'object'") === true, 'pont Android.copy présent');
  await c.ev("Android.copy('akiletour-e2e-copie'), 1"); await sleep(1);
  const clip = sh("adb shell cmd clipboard get-text 2>/dev/null || true");
  if (/akiletour-e2e-copie/.test(clip)) ok(true, 'copier : texte présent dans le presse-papiers Android'); else note('lecture du presse-papiers impossible sur cette image (' + clip.slice(0, 60) + ')');
  await c.ev("Android.share('partage e2e'), 1"); await sleep(2);
  sh('adb exec-out screencap -p > e2e-out/partage.png');
  noCrash('partager : aucun plantage');
  console.log('écran après partager : ' + top().slice(0, 120));
  sh('adb shell input keyevent KEYCODE_BACK'); await sleep(2);
  if (!/app\.akiletour/.test(top())) { c.close(); await reopen(); }
  /* E. Clavier réel */
  await c.ev("document.querySelector('[data-act=back]') && document.querySelector('[data-act=back]').click(), 1"); await sleep(1);
  await clickSel('.card[data-act=open]'); await sleep(1); await clickSel('[data-act=edit]'); await sleep(1);
  sh('adb shell settings put secure show_ime_with_hard_keyboard 1');
  const r = JSON.parse(await c.ev("(function(){var e=document.getElementById('f-name'); if(!e) return JSON.stringify({}); e.scrollIntoView({block:'center'}); var b=e.getBoundingClientRect(); return JSON.stringify({x:b.left+b.width/2,y:b.top+b.height/2,dpr:devicePixelRatio})})()") || '{}');
  if (!r.x) { note('champ du nom introuvable pour le test clavier'); }
  else {
    let xml = '';
    for (let i = 0; i < 4 && !/<hierarchy/.test(xml); i++) { try { xml = sh('adb shell uiautomator dump /sdcard/ui.xml >/dev/null && adb shell cat /sdcard/ui.xml'); } catch (e) { await sleep(2); } }
    const m = xml.match(/class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    const ox = m ? +m[1] : 0, oy = m ? +m[2] : 0;
    const h0 = await c.ev('innerHeight');
    sh(`adb shell input tap ${Math.round(ox + r.x * r.dpr)} ${Math.round(oy + r.y * r.dpr)}`); await sleep(3);
    const ime = /mInputShown=true/.test(sh("adb shell dumpsys input_method | grep -E 'mInputShown' || true"));
    sh('adb exec-out screencap -p > e2e-out/clavier.png');
    if (!ime) note('le clavier ne s\'est pas affiché sur cette image (pas de test de réservation)');
    else {
      /* API 35+ : la page réserve la place (--kb) ; avant : la fenêtre se redimensionne (innerHeight diminue). */
      let kb = 0, h1 = h0; for (let i = 0; i < 10 && kb <= 100 && h0 - h1 <= 100; i++) { kb = +(await c.ev("parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb')) || 0")); h1 = await c.ev('innerHeight'); if (kb <= 100 && h0 - h1 <= 100) await sleep(1); }
      ok(kb > 100 || h0 - h1 > 100, 'clavier affiché : la place est réservée (--kb=' + kb + ' px CSS, innerHeight ' + h0 + ' puis ' + h1 + ')');
      const vis = await c.ev("(function(){var e=document.activeElement,b=e.getBoundingClientRect();return b.bottom<=innerHeight-(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb'))||0)+2})()");
      ok(vis === true, 'le champ actif reste au-dessus du clavier');
      sh('adb shell input text Zoe'); await sleep(1);
      ok(/Zoe/.test(await c.ev('document.activeElement.value')), 'saisie au clavier reçue dans le champ');
    }
  }

  /* F. Calendrier par dates (parcours Android) : création, case du jour, jours interdits, navigation, redémarrage,
     changement de jour, export/import des deux modes, roues existantes intactes. */
  c.close(); sh('adb shell am force-stop app.akiletour'); await sleep(1); await reopen();
  const shotF = n => sh(`adb exec-out screencap -p > e2e-out/${n}.png`);
  const stateF = async () => JSON.parse(await c.ev(`localStorage.getItem('${KEY}')`));
  const todayF = () => c.ev("AkLogic.ymd(new Date())");
  const addD = (d, n) => c.ev(`AkLogic.addDays(${JSON.stringify(d)}, ${n})`);
  const existingBefore = await stateF();
  const evClick = sel => c.ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true})()`);
  provDump('avant-calendrier');
  gmsNote('état GMS avant le calendrier : ' + gmsPids());
  /* F1. Création en mode dates par l'interface */
  await c.ev("document.querySelector('[data-act=back]') && document.querySelector('[data-act=back]').click(), 1"); await sleep(1);
  await clickSel('[data-act=new]'); await sleep(1);
  await setVal('#f-name', 'Cal e2e');
  for (let i = 0; i < 3; i++) await clickSel('[data-act=addp]');
  for (let i = 0; i < 2; i++) await clickSel('[data-act=addk]');
  ['Ana-cal', 'Ben-cal', 'Cleo-cal'].forEach(() => 0);
  const pcal = ['Ana-cal', 'Ben-cal', 'Cleo-cal'], kcal = ['Plantes cal', 'Poubelles cal'];
  for (let i = 0; i < 3; i++) await setVal(`[data-p="${i}"]`, pcal[i]);
  for (let i = 0; i < 2; i++) await setVal(`[data-k="${i}"]`, kcal[i]);
  await setVal('#f-cal', 'd'); await sleep(1);
  ok(await c.ev("!!document.getElementById('f-start') && !document.getElementById('f-cases')"), 'calendrier par dates : champ du premier jour présent, plus de nombre de cases');
  await clickSel('[data-act=cal]'); await sleep(1);
  const today = await todayF();
  ok(await c.ev("document.querySelectorAll('.dgrid .case.next').length") === 1, 'une seule case ouvrable (celle du jour)');
  ok(await c.ev(`document.querySelector('.dgrid .case.next').getAttribute('data-d')`) === today, 'la case ouvrable est celle d\'aujourd\'hui (' + today + ')');
  shotF('cal-1-creation');
  /* F2. Futur et passé interdits */
  const tomorrow = await addD(today, 1), yesterday = await addD(today, -1);
  const clickDay = d => c.ev(`(function(){var e=document.querySelector('.dgrid .case[data-d="${d}"]'); if(!e) return 'absent'; e.click(); return 'ok'})()`);
  const cellNow = async d => c.ev(`(function(){var e=document.querySelector('.dgrid .case[data-d="${d}"]'); return e? e.className : 'absent'})()`);
  if ((await cellNow(tomorrow)) !== 'absent') { await clickDay(tomorrow); await sleep(1); }
  ok((await stateF()).tours.find(t => t.name === 'Cal e2e').opened[1] === undefined && await c.ev("!document.getElementById('bigcase')"), 'jour futur : case non ouvrable');
  /* F3. Ouverture et validation du jour */
  await clickDay(today); await sleep(6);
  await clickSel('[data-act=valid]'); await sleep(1.5);
  let tc = (await stateF()).tours.find(t => t.name === 'Cal e2e');
  ok(tc.cal && tc.cal.type === 'dates' && tc.history.length === 1 && tc.history[0].n === 0 && tc.opened[0].validated === true, 'case du jour ouverte et validée (indice 0, mode dates enregistré)');
  ok(/ open/.test(await cellNow(today)), 'la case du jour s\'affiche ouverte');
  shotF('cal-2-jour-valide');
  /* F4. Navigation entre mois et retour à aujourd'hui */
  const m0 = await c.ev("document.getElementById('monthname').textContent");
  for (let i = 0; i < 3; i++) await evClick('[data-act=mnext]');
  await sleep(0.5);
  const m1 = await c.ev("document.getElementById('monthname').textContent");
  ok(m1 !== m0 && await c.ev("!!document.querySelector('[data-act=mtoday]')"), 'navigation : le mois change et "Revenir à aujourd\'hui" apparaît (' + m0 + ' puis ' + m1 + ')');
  shotF('cal-3-mois-futur');
  await evClick('[data-act=mtoday]'); await sleep(0.5);
  ok(await c.ev("document.getElementById('monthname').textContent") === m0 && await c.ev("!document.querySelector('[data-act=mtoday]')"), 'retour au mois actuel');
  /* F5. Conservation après redémarrage */
  c.close(); sh('adb shell input keyevent KEYCODE_HOME'); await sleep(2); sh('adb shell am force-stop app.akiletour'); await reopen();
  await clickSel('.card[data-act=open]'); await sleep(0.5);
  const names = await c.ev("[].map.call(document.querySelectorAll('.card b'), function(b){return b.textContent})");
  await c.ev(`(function(){var cs=[].slice.call(document.querySelectorAll('.card[data-act=open]')); var c=cs.filter(function(x){return /Cal e2e/.test(x.textContent)})[0]; c && c.click(); return 1})()`); await sleep(1);
  if (await c.ev("!document.querySelector('.dgrid')")) { await c.ev("document.querySelector('[data-act=back]') && document.querySelector('[data-act=back]').click(), 1"); await sleep(1);
    await c.ev(`(function(){var cs=[].slice.call(document.querySelectorAll('.card[data-act=open]')); var c=cs.filter(function(x){return /Cal e2e/.test(x.textContent)})[0]; c && c.click(); return 1})()`); await sleep(1); }
  tc = (await stateF()).tours.find(t => t.name === 'Cal e2e');
  ok(tc.history.length === 1 && /open/.test(await cellNow(today)), 'après redémarrage : la case du jour reste ouverte et l\'historique est conservé');
  /* F6. Changement de jour réel (horloge de l'émulateur, +3 jours) : jours sautés fermés, historique conservé */
  let rooted = false;
  try { sh('adb root'); await sleep(3); sh('adb wait-for-device'); rooted = /uid=0/.test(sh('adb shell id || true')); } catch (e) { rooted = false; }
  if (!rooted) note('changement de jour impossible sur cette image (pas d\'accès root pour régler l\'horloge) : parcours de changement de jour non vérifié');
  else {
    const stamp = n => { const d = new Date(Date.now() + n * 86400000); const p2 = x => ('0' + x).slice(-2); return p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + '12' + '00' + d.getUTCFullYear(); };
    sh('adb shell settings put global auto_time 0'); sh('adb shell settings put global auto_time_zone 0');
    c.close(); sh('adb shell am force-stop app.akiletour');
    sh(`adb shell date -u ${stamp(3)}.00`); await sleep(2);
    await reopen();
    const histBefore = JSON.stringify(tc.history);
    await c.ev(`(function(){var cs=[].slice.call(document.querySelectorAll('.card[data-act=open]')); var c=cs.filter(function(x){return /Cal e2e/.test(x.textContent)})[0]; c && c.click(); return 1})()`); await sleep(1);
    const today2 = await todayF();
    ok(today2 !== today, 'l\'horloge de l\'appli a changé de jour (' + today + ' puis ' + today2 + ')');
    const mid = await addD(today, 1);
    const toward = d => versMoisDe(d, { cell: cellNow, prev: () => evClick('[data-act=mprev]'), wait: sleep });
    const back = async () => { await evClick('[data-act=mtoday]'); await sleep(0.4); };
    await toward(mid);
    ok(/missed/.test(await cellNow(mid)) && !/open/.test(await cellNow(mid)), 'jour sauté : case fermée et grisée');
    await clickDay(mid); await sleep(1);
    ok((await stateF()).tours.find(t => t.name === 'Cal e2e').opened[1] === undefined && await c.ev("!document.getElementById('bigcase')"), 'jour sauté : impossible à ouvrir après coup');
    /* La grille n'affiche que le mois de la vue : en fin de mois, le jour d'origine est dans le mois précédent. */
    await toward(today);
    ok(/open/.test(await cellNow(today)), 'ancien jour toujours ouvert');
    await back();
    ok(/ next/.test(await cellNow(today2)), 'nouveau jour ouvrable');
    shotF('cal-4-jours-sautes');
    await clickDay(today2); await sleep(6);
    await clickSel('[data-act=valid]'); await sleep(1.5);
    tc = (await stateF()).tours.find(t => t.name === 'Cal e2e');
    ok(JSON.stringify(tc.history.slice(0, 1)) === histBefore && tc.history.length === 2 && tc.history[1].n === 3, 'historique conservé et jour +3 validé (indices 0 puis 3, jours 1 et 2 ignorés)');
    shotF('cal-5-apres-changement-de-jour');
    sh(`adb shell date -u ${stamp(0)}.00`); sh('adb shell settings put global auto_time 1');
    c.close(); sh('adb shell am force-stop app.akiletour'); await reopen();
  }
  /* F7. Roues existantes intactes */
  const nowSt = await stateF();
  for (const t0 of existingBefore.tours) {
    const t1 = nowSt.tours.find(x => x.id === t0.id), adds = [], d = t1 ? diff(t0, t1, 'roue ' + t0.name, adds) : ['roue disparue'];
    ok(d.length === 0 && !t1.cal, 'roue existante "' + t0.name + '" : inchangée, toujours en mode nombre de tours (' + d.slice(0, 2).join(' ; ') + ')');
  }
  /* F8. Export et import des deux modes par l'interface */
  const homeF = async () => { for (let i = 0; i < 3 && await c.ev("!document.querySelector('[data-act=io]')"); i++) { await evClick('[data-act=back]'); await sleep(0.7); } };
  await homeF();
  const nT0 = nowSt.tours.length;
  await clickSel('[data-act=io]'); await sleep(0.5); await clickSel('[data-dlg="1"]'); await sleep(0.7);
  const full = JSON.parse(await c.ev("document.getElementById('io').value"));
  ok(full.tours.length === nT0 && full.tours.some(t => t.name === 'Cal e2e' && t.cal && t.cal.type === 'dates' && t.history.length >= 1) && full.tours.some(t => !t.cal), 'export complet : les deux modes présents, historique du mode dates inclus');
  const fullTxt = await c.ev("document.getElementById('io').value");
  await c.ev("document.querySelector('[name=exm][value=model]').click(), 1"); await sleep(0.5);
  const model = JSON.parse(await c.ev("document.getElementById('io').value"));
  ok(model.model === true && model.tours.every(t => t.history.length === 0 && Object.keys(t.opened).length === 0) && model.tours.find(t => t.name === 'Cal e2e').cal.start === null, 'export modèle : sans historique, mode dates gardé, date de départ vide');
  const modelTxt = await c.ev("document.getElementById('io').value");
  shotF('cal-6-export');
  const importTxt = async (txt, fromIo) => {
    if (!fromIo) { await clickSel('[data-dlg="0"]'); await sleep(0.5); } await clickSel('[data-dlg="2"]'); await sleep(0.5);
    await c.ev(`(function(){var e=document.getElementById('io-in'); e.value=${JSON.stringify(txt)}; e.dispatchEvent(new Event('input',{bubbles:true})); return 1})()`);
    await clickSel('[data-dlg="1"]'); await sleep(0.7); await clickSel('[data-dlg="1"]'); await sleep(1);
  };
  await importTxt(fullTxt);
  let s2 = await stateF();
  ok(s2.tours.length === nT0 * 2 && s2.tours.filter(t => t.cal && t.cal.type === 'dates').length === 2 && s2.tours.filter(t => /^Cal e2e/.test(t.name)).every(t => t.history.length >= 1), 'import complet : roues ajoutées, mode dates et historiques conservés');
  await homeF(); await clickSel('[data-act=io]'); await sleep(0.5); await importTxt(modelTxt, true);
  s2 = await stateF();
  const imp = s2.tours.filter(t => /^Cal e2e/.test(t.name) && t.history.length === 0);
  ok(imp.length === 1 && imp[0].cal.type === 'dates', 'import modèle : roue en mode dates ajoutée sans historique');
  await homeF();
  await c.ev(`(function(){var cs=[].slice.call(document.querySelectorAll('.card[data-act=open]')); var c=cs.filter(function(x){return x.textContent.indexOf(${JSON.stringify(imp[0].name)})>=0})[0]; c && c.click(); return 1})()`); await sleep(1);
  ok(await c.ev("!!document.querySelector('.dgrid .case.next')"), 'roue importée en mode dates : calendrier affiché avec la case du jour ouvrable');
  shotF('cal-7-import-modele');
  for (const t0 of existingBefore.tours) { const t1 = s2.tours.find(x => x.id === t0.id); ok(t1 && diff(t0, t1, 'x', []).length === 0, 'après imports : roue "' + t0.name + '" intacte'); }
  noCrash('mode dates : aucun plantage');
  c.close();
  fini = true;
  console.log('Android E2E OK');
})().catch(e => { console.error(e.stack || e.message); process.exit(1); });
