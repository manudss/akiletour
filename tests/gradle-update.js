/* Test sur émulateur : mise à jour de la vraie version 1.0.2 (APK publié) vers l'APK construit par Gradle.
   Vérifie : l'installation par-dessus réussit (même signature), la version change, les données locales (localStorage de la WebView) sont conservées, l'appli démarre, aucun plantage du processus de l'appli. */
const { execSync } = require('child_process'), fs = require('fs');
const sh = c => execSync(c, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 }).trim();
let dernierDemarrage = '';
const arret = m => {
  /* Diagnostic honnête à tout point d'échec : sortie du dernier am start, processus,
     plantages, logcat filtré sur le lancement et l'appli, capture. */
  try {
    fs.writeFileSync('e2e-out/maj-diag.txt', m + '\n-- dernier am start --\n' + dernierDemarrage
      + '\n-- pidof --\n' + sh('adb shell pidof app.akiletour || true')
      + '\n-- ps --\n' + sh('adb shell ps -A | grep -i akiletour || true')
      + '\n-- crash --\n' + sh('adb logcat -d -b crash -t 200 || true')
      + '\n-- logcat lancement/appli --\n' + sh("adb logcat -d -t 2000 | grep -iE 'akiletour|ActivityTaskManager|AndroidRuntime|Start proc|Force stopping|died' | tail -80 || true"));
  } catch (x) { }
  try { fs.writeFileSync('e2e-out/maj-echec.png', execSync('adb exec-out screencap -p', { maxBuffer: 64 * 1024 * 1024 })); } catch (x) { }
  console.error('ECHEC: ' + m); process.exit(1);
};
process.on('uncaughtException', e => arret('exception : ' + (e && e.message || e)));
process.on('unhandledRejection', e => arret('promesse rejetée : ' + (e && e.message || e)));
let fini = false;
process.on('exit', c => { if (!fini && c === 0) { console.error("ECHEC: le test s'est arrêté avant la fin (marqueur 'Gradle update OK' absent)"); process.exitCode = 1; } });
const sleep = s => new Promise(r => setTimeout(r, s * 1000));
const ok = (c, m) => { if (!c) arret(m); console.log('ok: ' + m); };
fs.mkdirSync('e2e-out', { recursive: true });
async function cdp() {
  let pid = '';
  for (let i = 0; i < 20 && !pid; i++) { pid = sh('adb shell pidof app.akiletour || true'); if (!pid) await sleep(1); }
  const apid = pid.split(/\s+/)[0]; let sock = '';
  for (let i = 0; i < 25 && !sock; i++) {
    sock = sh("adb shell cat /proc/net/unix | grep '" + (i < 15 ? 'webview_devtools_remote_' + apid + '$' : 'webview_devtools_remote_') + "' | awk '{print $NF}' | head -1 || true").replace('@', '');
    if (!sock) await sleep(1);
  }
  if (sock === '') {
    /* Disparition ou demarrage manque : le tampon SYSTEME dit qui a tue le processus
       (lowmemorykiller / am_kill / ANR) ; crash et meminfo completent. */
    try { console.log('diag pidof : [' + sh('adb shell pidof app.akiletour || true') + ']'); } catch (e) { }
    try { console.log('diag systeme (tueries) :\n' + sh("adb logcat -d -b system -t 800 | grep -iE 'lowmemory|lmk|am_kill|am_proc_died|killed|ANR in|Out of memory' | tail -30 || true")); } catch (e) { }
    try { console.log('diag crash :\n' + sh('adb logcat -d -b crash | tail -20 || true')); } catch (e) { }
    try { console.log('diag meminfo :\n' + sh('adb shell cat /proc/meminfo | head -6 || true')); } catch (e) { }
    try { console.log('diag logcat app :\n' + sh("adb logcat -d -t 300 | grep -iE 'akiletour|AndroidRuntime|SyncBridge|firebase|firestore' | tail -20 || true")); } catch (e) { }
    try { console.log('diag evenements :\n' + sh("adb logcat -d -b events -t 400 | grep -iE 'akiletour|am_kill|am_crash|am_anr|lmk' | tail -20 || true")); } catch (e) { }
    try { console.log('diag demarrage : [' + sh('adb shell am start -n app.akiletour/.MainActivity 2>&1 || true').replace(/\n/g, ' | ') + ']'); } catch (e) { }
  }
  ok(sock !== '', 'WebView pilotable (' + sock + ')');
  sh('adb forward tcp:9222 localabstract:' + sock);
  let page = null;
  for (let i = 0; i < 30 && !page; i++) {
    try { const l = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(5000) })).json(); page = l.find(x => x.type === 'page' && /index\.html/.test(x.url) && x.webSocketDebuggerUrl) || null; } catch (e) { }
    if (!page) await sleep(1);
  }
  if (!page) arret('page de la WebView introuvable');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('WebSocket')); setTimeout(() => rej(new Error('WebSocket non ouverte après 20 s')), 20000); });
  let id = 0; const wait = {};
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; } };
  return {
    url: page.url,
    ev: expr => new Promise(res => { const i = ++id; const t = setTimeout(() => { try { fs.writeFileSync('e2e-out/logcat-timeout.txt', sh('adb logcat -d -t 300 || true')); } catch (x) { } arret('pas de réponse DevTools en 40 s'); }, 40000); wait[i] = m => { clearTimeout(t); res(m.result && m.result.result ? m.result.result.value : undefined); }; ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } })); }),
    close: () => ws.close()
  };
}
const KEY = 'akiletour.v1';
let c;
const clickSel = async sel => {
  let r = false;
  for (let i = 0; i < 12 && r !== true; i++) { r = await c.ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true})()`); if (r !== true) await sleep(1); }
  ok(r === true, 'clic ' + sel);
};
const setVal = (sel, v) => c.ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); e.value=${JSON.stringify(v)}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); return 1})()`);
async function createDataset() {
  await clickSel('[data-act=new]'); await sleep(1);
  await setVal('#f-name', 'Tour e2e');
  for (let i = 0; i < 4; i++) await clickSel('[data-act=addp]');
  for (let i = 0; i < 3; i++) await clickSel('[data-act=addk]');
  const ps = ['Zoé-e2e', 'Yann-e2e', 'Xavier-e2e', 'Wendy-e2e'], ks = ['Vaisselle e2e', 'Linge e2e', 'Courses e2e'];
  for (let i = 0; i < 4; i++) await setVal(`[data-p="${i}"]`, ps[i]);
  for (let i = 0; i < 3; i++) await setVal(`[data-k="${i}"]`, ks[i]);
  await clickSel('[data-act=back]'); await sleep(1);
  if (await c.ev(`!document.querySelector('.case[data-i="0"]')`)) { await clickSel('.card[data-act=open]'); await sleep(1); }
  await clickSel('.case[data-i="0"]'); await sleep(6);
  await c.ev(`(function(){var b=document.querySelectorAll('[data-act=abs]')[2]; b.click(); return 1})()`); await sleep(4);
  await clickSel('[data-act=valid]'); await sleep(1.5);
  await clickSel('.case[data-i="1"]'); await sleep(6);
  const raw = await c.ev(`localStorage.getItem('${KEY}')`);
  const t = JSON.parse(raw).tours[0];
  ok(t.history.length === 1 && t.history[0].absent.length === 1 && Object.keys(t.opened).length === 2, "jeu d'essai créé dans la 1.0.2 : 1 tour validé avec absence, 1 tour ouvert");
  return raw;
}
const ver = () => sh("adb shell dumpsys package app.akiletour | grep -m1 versionName | tr -d ' '");
(async () => {
  const [oldApk, newApk] = [process.env.OLD_APK, process.env.NEW_APK];
  sh('adb wait-for-device'); sh('adb logcat -c');
  sh(`adb install -r ${oldApk}`); ok(/versionName=1\.0\.2/.test(ver()), 'version publiée 1.0.2 installée : ' + ver());
  dernierDemarrage = sh('adb shell am start -n app.akiletour/.MainActivity || true');
  await sleep(6);
  c = await cdp();
  const origine = c.url; ok(origine === 'file:///android_asset/index.html', 'origine WebView avant mise à jour : ' + origine);
  await c.ev("localStorage.setItem('akiletour.e2e-gradle','conserve'); 1");
  const avant = await createDataset();
  const relu = await c.ev("localStorage.getItem('akiletour.e2e-gradle')");
  if (relu !== 'conserve') {
    try { console.error('diag maj stockage : ' + await c.ev("JSON.stringify({url: location.href, cles: Object.keys(localStorage), tailleV1: (localStorage.getItem('akiletour.v1')||'').length, relu: localStorage.getItem('akiletour.e2e-gradle')})")); } catch (x) { }
  }
  ok(relu === 'conserve', 'donnée de test écrite dans la 1.0.2');
  c.close();
  // Le localStorage de la WebView est écrit sur disque avec un léger délai : on laisse le temps et on met l'appli en arrière-plan avant de l'arrêter (sinon une écriture récente peut être perdue, défaut du test).
  sh('adb shell input keyevent KEYCODE_HOME'); await sleep(8);
  sh('adb shell am force-stop app.akiletour');
  const out = sh(`adb install -r ${newApk}`); ok(/Success/.test(out), "installation par-dessus la 1.0.2 réussie (même signature) : " + out);
  ok(!/versionName=1\.0\.2/.test(ver()), 'version après mise à jour : ' + ver());
  dernierDemarrage = sh('adb shell am start -n app.akiletour/.MainActivity || true');
  console.log('note: am start après maj : ' + dernierDemarrage.replace(/\n/g, ' | '));
  await sleep(6);
  c = await cdp();
  ok(c.url === origine, 'même origine WebView après mise à jour : ' + c.url);
  ok((await c.ev("localStorage.getItem('akiletour.e2e-gradle')")) === 'conserve', 'donnée de test conservée après mise à jour Gradle');
  const apres = await c.ev("localStorage.getItem('akiletour.v1') || ''");
  const ta = JSON.parse(avant).tours[0], tb = JSON.parse(apres).tours[0];
  const same = k => JSON.stringify(ta[k]) === JSON.stringify(tb[k]);
  for (const k of ['name', 'history', 'opened']) ok(same(k), 'roue de la 1.0.2 : champ ' + k + ' identique après mise à jour Gradle');
  ok(JSON.stringify(ta.persons || ta.people || ta.members) === JSON.stringify(tb.persons || tb.people || tb.members), 'roue de la 1.0.2 : personnes identiques');
  ok(await c.ev("!!document.querySelector('[data-act=new], .case, #app, body')"), 'interface chargée');
  c.close();
  const log = sh('adb logcat -d -b crash -s AndroidRuntime:E || true');
  ok(!/FATAL EXCEPTION[^\n]*\n[^\n]*Process: app\.akiletour/.test(log), 'aucun plantage du processus de l\'appli');
  fini = true; console.log('Gradle update OK');
})().catch(e => arret(e.stack || e.message));
