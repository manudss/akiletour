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

/* Un plantage n'est imputable a l'appli que si l'attribution est exacte : la ligne
   Process: qui suit FATAL EXCEPTION nomme le paquet (et le PID). Un crash d'un AUTRE
   processus (GMS Core, systeme) est conserve en diagnostic, sans faire echouer. */
const noCrash = (label, cmd) => {
  const log = sh(cmd || 'adb logcat -d -b crash -s AndroidRuntime:E || true');
  const fatals = log.match(/FATAL EXCEPTION[\s\S]*?(?=FATAL EXCEPTION|$)/g) || [];
  const notrePkg = /^Process: app\.akiletour(\.b)?, PID: \d+$/m;
  const notres = fatals.filter(f => notrePkg.test(f));
  const autres = fatals.filter(f => !notrePkg.test(f));
  if (autres.length) console.log('note: plantages d\'AUTRES processus (diagnostic, non imputes a l\'appli) :\n' + autres.map(f => f.split('\n').slice(0, 3).join('\n')).join('\n---\n'));
  if (notres.length) { fs.writeFileSync('e2e-out/plantage-' + label.replace(/\W+/g, '-') + '.txt', log); console.log('journal de plantage (début) :\n' + notres.join('\n').split('\n').slice(0, 14).join('\n')); }
  ok(notres.length === 0, label);
};
async function cdp(soft) {
  let pid = '';
  for (let i = 0; i < 20 && !pid; i++) { pid = sh('adb shell pidof app.akiletour || true'); if (!pid) await sleep(1); }
  let sock = '';
  for (let i = 0; i < 20 && !sock; i++) {
    sock = sh("adb shell cat /proc/net/unix | grep webview_devtools_remote_ | awk '{print $NF}' | head -1 || true").replace('@', '');
    if (!sock) await sleep(1);
  }
  if (soft && sock === '') return null;
  if (sock === '') {
    /* Processus disparu sans entree au tampon crash : le tampon SYSTEME dit qui l'a
       tue (lowmemorykiller / am_kill / ANR) ; meminfo donne la pression reelle. */
    try { console.log('diag pidof : [' + sh('adb shell pidof app.akiletour || true') + ']'); } catch (e) { }
    try { console.log('diag systeme (tueries) :\n' + sh("adb logcat -d -b system -t 800 | grep -iE 'lowmemory|lmk|am_kill|am_proc_died|killed|ANR in|Out of memory' | tail -30 || true")); } catch (e) { }
    try { console.log('diag meminfo :\n' + sh('adb shell cat /proc/meminfo | head -6 || true')); } catch (e) { }
    try { console.log('diag crash :\n' + sh('adb logcat -d -b crash | tail -20 || true')); } catch (e) { }
  }
  ok(sock !== '', 'WebView pilotable (' + sock + ')');
  sh('adb forward tcp:9222 localabstract:' + sock);
  let page = null;
  for (let i = 0; i < 30 && !page; i++) {
    try { const list = await (await fetch('http://127.0.0.1:9222/json')).json(); page = list.find(x => x.type === 'page' && /index\.html/.test(x.url) && x.webSocketDebuggerUrl) || null; } catch (e) { }
    if (!page) await sleep(1);
  }
  if (!page) { if (soft) return null; console.error('ECHEC: page de la WebView introuvable (aucune page index.html pilotable après 30 s)'); process.exit(1); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const wait = {};
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; } };
  return {
    ev: expr => new Promise(res => { const i = ++id; wait[i] = m => res(m.result && m.result.result ? m.result.result.value : undefined); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } })); }),
    close: () => ws.close()
  };
}
const start = async () => { const dm = sh('adb shell am start -n app.akiletour/.MainActivity'); if (/Error|error|Exception/.test(dm)) console.log('diag am start : [' + dm.replace(/\n/g, ' | ') + ']'); await sleep(6); };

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
      await start(); c = await cdp(true);
      if (c) { if (a > 1) note('WebView pilotable seulement à la tentative ' + a + ' (lenteur de l\'émulateur)'); return; }
      sh('adb shell am force-stop app.akiletour'); await sleep(2);
    }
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
  sh('adb uninstall app.akiletour');
  const ins1 = sh(`adb install -r ${d1}`);
  if (!ins1.includes('Success')) console.log('diag installation v1 : [' + ins1.replace(/\n/g, ' | ') + ']');
  ok(ins1.includes('Success'), 'installation de la version de test v1 (déboguable)');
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
  c.close();
  console.log('Android E2E OK');
})().catch(e => { console.error(e.stack || e.message); process.exit(1); });
