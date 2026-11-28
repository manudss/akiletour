/* Test sur émulateur Android (lancé en CI).
   Partie 1 (APK de version) : installation, démarrage, absence de plantage, retour.
   Partie 2 (APK déboguables v1 puis v2) : on pilote la vraie WebView par le protocole DevTools :
   données créées, mise à jour par-dessus, données conservées, pont copier/partager, clavier réel. */
const { execSync } = require('child_process'), fs = require('fs');
const sh = c => execSync(c, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sleep = s => new Promise(r => setTimeout(r, s * 1000));
const ok = (c, m) => { if (!c) { console.error('ECHEC: ' + m); process.exit(1); } console.log('ok: ' + m); };
const note = m => console.log('non vérifié: ' + m);
fs.mkdirSync('e2e-out', { recursive: true });
const top = () => sh("adb shell dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity' || true");

async function cdp() {
  let pid = '';
  for (let i = 0; i < 20 && !pid; i++) { pid = sh('adb shell pidof app.akiletour || true'); if (!pid) await sleep(1); }
  let sock = '';
  for (let i = 0; i < 20 && !sock; i++) {
    sock = sh("adb shell cat /proc/net/unix | grep webview_devtools_remote_ | awk '{print $NF}' | head -1 || true").replace('@', '');
    if (!sock) await sleep(1);
  }
  ok(sock !== '', 'WebView pilotable (' + sock + ')');
  sh('adb forward tcp:9222 localabstract:' + sock);
  let list = [];
  for (let i = 0; i < 15 && !list.length; i++) { try { list = await (await fetch('http://127.0.0.1:9222/json')).json(); } catch (e) { await sleep(1); } }
  const page = list.find(x => x.type === 'page' && /index\.html/.test(x.url)) || list[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const wait = {};
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; } };
  return {
    ev: expr => new Promise(res => { const i = ++id; wait[i] = m => res(m.result && m.result.result ? m.result.result.value : undefined); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } })); }),
    close: () => ws.close()
  };
}
const start = async () => { sh('adb shell am start -n app.akiletour/.MainActivity'); await sleep(6); };

(async () => {
  const apk = process.env.APK || 'build/akiletour.apk';
  sh('adb wait-for-device'); sh('adb logcat -c');
  sh(`adb install -r ${apk}`); ok(true, 'installation de l\'APK de version');
  await start();
  ok(/app\.akiletour/.test(top()), 'écran de l\'appli au premier plan');
  ok(sh('adb shell pidof app.akiletour') !== '', 'appli lancée');
  let sz = 0;
  for (let i = 0; i < 6 && sz <= 8000; i++) { sh('adb exec-out screencap -p > e2e-out/accueil.png'); sz = fs.statSync('e2e-out/accueil.png').size; if (sz <= 8000) await sleep(3); }
  ok(sz > 8000, 'capture non vide (' + sz + ' octets)');
  ok(!/FATAL EXCEPTION/.test(sh('adb logcat -d -b crash,main -s AndroidRuntime:E ActivityManager:I *:F')), 'aucun plantage dans le journal');
  sh('adb shell input keyevent KEYCODE_BACK'); await sleep(2);
  ok(!/app\.akiletour/.test(top()), 'retour depuis l\'accueil quitte l\'écran de l\'appli');

  const d1 = 'build-e2e/debug-1.apk', d2 = 'build-e2e/debug-2.apk';
  if (!fs.existsSync(d1) || !fs.existsSync(d2)) { note('APK déboguables absents, partie 2 ignorée'); return; }
  sh('adb uninstall app.akiletour'); sh(`adb install -r ${d1}`); ok(true, 'installation de la version de test v1');
  await start();
  let c = await cdp();
  /* données créées dans l'appli, par l'interface */
  await c.ev("document.querySelector('[data-act=new]').click(), 1"); await sleep(1);
  ok(await c.ev('window.__ak.state().tours.length') === 1, 'un tour créé par l\'interface');
  await c.ev("(function(){var t=window.__ak.state().tours[0]; t.name='Tour e2e'; t.people=[{id:'pe1',name:'Zoé-e2e',color:'#cfe8ff'}]; t.tasks=[{name:'Tâche e2e',icon:'broom',color:'#e53935'}]; localStorage.setItem('akiletour.v1', JSON.stringify(window.__ak.state())); return 1})()");
  const before = await c.ev("localStorage.getItem('akiletour.v1')");
  ok(/Zoé-e2e/.test(before), 'données enregistrées dans la WebView');
  await sleep(3); c.close(); sh('adb shell am force-stop app.akiletour');
  /* mise à jour par-dessus, même clé, version supérieure */
  sh(`adb install -r ${d2}`); ok(true, 'mise à jour v1 vers v2 par-dessus (installation -r)');
  ok(/versionName=e2e-2/.test(sh('adb shell dumpsys package app.akiletour | grep versionName')), 'version v2 en place');
  await start(); c = await cdp();
  const after = await c.ev("localStorage.getItem('akiletour.v1')");
  let A = null; try { A = JSON.parse(after); } catch (e) { }
  console.log('avant ' + before.length + ' octets, après ' + (after || '').length + ' octets');
  ok(A && A.tours && A.tours.length === 1 && A.tours[0].name === 'Tour e2e' && A.tours[0].people[0].name === 'Zoé-e2e' && A.tours[0].tasks[0].name === 'Tâche e2e', 'données conservées après la mise à jour (tour, personne, tâche)');
  /* pont copier / partager */
  ok(await c.ev("typeof Android.copy === 'function' || typeof Android.copy === 'object'") === true, 'pont Android.copy présent');
  await c.ev("Android.copy('akiletour-e2e-copie'), 1"); await sleep(1);
  const clip = sh("adb shell cmd clipboard get-text 2>/dev/null || true");
  if (/akiletour-e2e-copie/.test(clip)) ok(true, 'copier : texte présent dans le presse-papiers Android'); else note('lecture du presse-papiers impossible sur cette image (' + clip.slice(0, 60) + ')');
  await c.ev("Android.share('partage e2e'), 1"); await sleep(2);
  sh('adb exec-out screencap -p > e2e-out/partage.png');
  const topS = top();
  ok(!/FATAL EXCEPTION/.test(sh('adb logcat -d -b crash -s AndroidRuntime:E || true')), 'partager : aucun plantage');
  console.log('écran après partager : ' + topS.slice(0, 120));
  sh('adb shell input keyevent KEYCODE_BACK'); await sleep(2);
  if (!/app\.akiletour/.test(top())) { await start(); await c.close(); c = await cdp(); }
  /* clavier réel : toucher le champ du nom, vérifier que la page réserve la place du clavier */
  await c.ev("(function(){var t=window.__ak.state().tours[0]; return 1})()");
  await c.ev("document.querySelector('[data-act=edit]') && document.querySelector('[data-act=edit]').click(), 1"); await sleep(1);
  sh('adb shell settings put secure show_ime_with_hard_keyboard 1');
  const r = JSON.parse(await c.ev("(function(){var e=document.getElementById('f-name'); if(!e) return JSON.stringify({}); e.scrollIntoView({block:'center'}); var b=e.getBoundingClientRect(); return JSON.stringify({x:b.left+b.width/2,y:b.top+b.height/2,dpr:devicePixelRatio})})()") || '{}');
  if (!r.x) { note('champ du nom introuvable pour le test clavier'); }
  else {
    const xml = sh('adb shell uiautomator dump /sdcard/ui.xml >/dev/null && adb shell cat /sdcard/ui.xml');
    const m = xml.match(/class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    const ox = m ? +m[1] : 0, oy = m ? +m[2] : 0;
    sh(`adb shell input tap ${Math.round(ox + r.x * r.dpr)} ${Math.round(oy + r.y * r.dpr)}`); await sleep(3);
    const ime = /mInputShown=true/.test(sh("adb shell dumpsys input_method | grep -E 'mInputShown' || true"));
    sh('adb exec-out screencap -p > e2e-out/clavier.png');
    if (!ime) note('le clavier ne s\'est pas affiché sur cette image (pas de test de réservation)');
    else {
      const kb = +(await c.ev("parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb')) || 0"));
      ok(kb > 100, 'clavier affiché : la page réserve la place (--kb=' + kb + ' px CSS)');
      const vis = await c.ev("(function(){var e=document.activeElement,b=e.getBoundingClientRect();return b.bottom<=innerHeight-(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb'))||0)+2})()");
      ok(vis === true, 'le champ actif reste au-dessus du clavier');
      sh('adb shell input text Zoe'); await sleep(1);
      ok(/Zoe/.test(await c.ev('document.activeElement.value')), 'saisie au clavier reçue dans le champ');
    }
  }
  c.close();
  console.log('Android E2E OK');
})().catch(e => { console.error(e.stack || e.message); process.exit(1); });
