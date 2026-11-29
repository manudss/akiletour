/* Test sur émulateur : la synchro est OPTIONNELLE et inactive tant que l'utilisateur ne l'active pas.
   Vérifie : Firebase non initialisé au démarrage, aucune connexion réseau de l'appli, aucune trace d'initialisation Firebase dans le journal ;
   puis activation avec une configuration factice (initialisation seulement là), puis désactivation. */
const { execSync } = require('child_process'), fs = require('fs');
const sh = c => execSync(c, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 }).trim();
const arret = m => { console.error('ECHEC: ' + m); process.exit(1); };
process.on('uncaughtException', e => arret('exception : ' + (e && e.message || e)));
process.on('unhandledRejection', e => arret('promesse rejetée : ' + (e && e.message || e)));
let fini = false;
process.on('exit', c => { if (!fini && c === 0) { console.error("ECHEC: le test s'est arrêté avant la fin (marqueur 'Sync optin OK' absent)"); process.exitCode = 1; } });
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

const connexionsAppli = uid => { const raw = ['tcp', 'tcp6'].map(f => sh('adb shell cat /proc/net/' + f + ' || true')).join('\n'); if (!/local_address/.test(raw)) return -1; return raw.split('\n')
  .map(l => l.trim().split(/\s+/)).filter(x => x.length > 8 && x[7] === String(uid) && x[3] === '01' && !/^0100007F|^0000000000000000FFFF00000100007F|^00000000000000000000000001000000/.test(x[2].split(':')[0])).length; };
(async () => {
  const apk = process.env.NEW_APK;
  sh('adb wait-for-device'); sh('adb logcat -c');
  sh(`adb install -r ${apk}`); ok(true, 'APK Gradle avec la bibliothèque Firebase installé');
  sh('adb shell am start -n app.akiletour/.MainActivity'); await sleep(8);
  const uid = sh("adb shell dumpsys package app.akiletour | grep -m1 'userId=' | sed 's/.*userId=//' | tr -dc 0-9");
  const c = await cdp();
  const etat = JSON.parse(await c.ev("AndroidSync.etat()"));
  ok(etat.initialise === false && etat.apps === 0, 'avant activation : Firebase non initialisé (' + JSON.stringify(etat) + ')');
  await sleep(10);
  const nb = connexionsAppli(uid);
  if (nb === -1) console.log('non vérifié: /proc/net/tcp illisible sur cet émulateur, connexions non comptées'); else ok(nb === 0, "avant activation : aucune connexion réseau établie par l'appli (uid " + uid + ", " + nb + ')');
  const pidApp = sh('adb shell pidof app.akiletour').split(/\s+/)[0];
  const log = sh("adb logcat -d --pid=" + pidApp + " | grep -a -i -E 'FirebaseApp|FirebaseInitProvider|firestore|FirebaseAuth' || true");
  ok(log === '', "avant activation : aucune trace Firebase dans le journal" + (log ? ' : ' + log.slice(0, 200) : ''));
  const r = JSON.parse(await c.ev("AndroidSync.activer(JSON.stringify({apiKey:'cle-factice-pour-test',appId:'1:1:android:1',projectId:'demo-akiletour'}))"));
  ok(r.ok === true, 'activation avec configuration factice');
  const e2 = JSON.parse(await c.ev("AndroidSync.etat()"));
  ok(e2.initialise === true, "après activation : Firebase initialisé seulement maintenant (" + JSON.stringify(e2) + ')');
  const rr = JSON.parse(await c.ev("AndroidSync.activer('{}')"));
  ok(rr.ok === false, 'configuration incomplète refusée');
  ok((await c.ev("AndroidSync.desactiver()")) === true, 'désactivation : Firebase supprimé');
  const e3 = JSON.parse(await c.ev("AndroidSync.etat()"));
  ok(e3.initialise === false, 'après désactivation : non initialisé');
  c.close();
  const crash = sh('adb logcat -d -b crash -s AndroidRuntime:E || true');
  ok(!/FATAL EXCEPTION[^\n]*\n[^\n]*Process: app\.akiletour/.test(crash), "aucun plantage du processus de l'appli");
  fini = true; console.log('Sync optin OK');
})().catch(e => arret(e.stack || e.message));
