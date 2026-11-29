/* Test sur émulateur : mise à jour de la vraie version 1.0.2 (APK publié) vers l'APK construit par Gradle.
   Vérifie : l'installation par-dessus réussit (même signature), la version change, les données locales (localStorage de la WebView) sont conservées, l'appli démarre, aucun plantage du processus de l'appli. */
const { execSync } = require('child_process'), fs = require('fs');
const sh = c => execSync(c, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 }).trim();
const arret = m => { console.error('ECHEC: ' + m); process.exit(1); };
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
    ev: expr => new Promise(res => { const i = ++id; const t = setTimeout(() => { try { fs.writeFileSync('e2e-out/logcat-timeout.txt', sh('adb logcat -d -t 300 || true')); } catch (x) { } arret('pas de réponse DevTools en 40 s'); }, 40000); wait[i] = m => { clearTimeout(t); res(m.result && m.result.result ? m.result.result.value : undefined); }; ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } })); }),
    close: () => ws.close()
  };
}
const ver = () => sh("adb shell dumpsys package app.akiletour | grep -m1 versionName | tr -d ' '");
(async () => {
  const [oldApk, newApk] = [process.env.OLD_APK, process.env.NEW_APK];
  sh('adb wait-for-device'); sh('adb logcat -c');
  sh(`adb install -r ${oldApk}`); ok(/versionName=1\.0\.2/.test(ver()), 'version publiée 1.0.2 installée : ' + ver());
  sh('adb shell am start -n app.akiletour/.MainActivity'); await sleep(6);
  let c = await cdp();
  await c.ev("localStorage.setItem('akiletour.e2e-gradle','conserve'); 1");
  const avant = await c.ev("localStorage.getItem('akiletour.v1') || ''");
  ok((await c.ev("localStorage.getItem('akiletour.e2e-gradle')")) === 'conserve', 'donnée de test écrite dans la 1.0.2');
  c.close();
  // Le localStorage de la WebView est écrit sur disque avec un léger délai : on laisse le temps et on met l'appli en arrière-plan avant de l'arrêter (sinon une écriture récente peut être perdue, défaut du test).
  sh('adb shell input keyevent KEYCODE_HOME'); await sleep(8);
  sh('adb shell am force-stop app.akiletour');
  const out = sh(`adb install -r ${newApk}`); ok(/Success/.test(out), "installation par-dessus la 1.0.2 réussie (même signature) : " + out);
  ok(!/versionName=1\.0\.2/.test(ver()), 'version après mise à jour : ' + ver());
  sh('adb shell am start -n app.akiletour/.MainActivity'); await sleep(6);
  c = await cdp();
  ok((await c.ev("localStorage.getItem('akiletour.e2e-gradle')")) === 'conserve', 'donnée de test conservée après mise à jour Gradle');
  ok((await c.ev("localStorage.getItem('akiletour.v1') || ''")) === avant, 'données de l\'appli (akiletour.v1) identiques après mise à jour');
  ok(await c.ev("!!document.querySelector('[data-act=new], .case, #app, body')"), 'interface chargée');
  c.close();
  const log = sh('adb logcat -d -b crash -s AndroidRuntime:E || true');
  ok(!/FATAL EXCEPTION[^\n]*\n[^\n]*Process: app\.akiletour/.test(log), 'aucun plantage du processus de l\'appli');
  fini = true; console.log('Gradle update OK');
})().catch(e => arret(e.stack || e.message));
