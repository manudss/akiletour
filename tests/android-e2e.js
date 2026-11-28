/* Test sur émulateur Android (lancé en CI) : installation, démarrage, absence de plantage, retour, mise à jour. */
const { execSync } = require('child_process'), fs = require('fs');
const sh = c => execSync(c, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sleep = s => new Promise(r => setTimeout(r, s * 1000));
const ok = (c, m) => { if (!c) { console.error('ECHEC: ' + m); process.exit(1); } console.log('ok: ' + m); };
fs.mkdirSync('e2e-out', { recursive: true });
(async () => {
  const apk = process.env.APK || 'build/akiletour.apk', upd = process.env.APK_UPDATE;
  sh('adb wait-for-device'); sh('adb logcat -c');
  sh(`adb install -r ${apk}`); ok(true, 'installation');
  const pre = sh("adb shell dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity' || true");
  sh('adb shell am start -n app.akiletour/.MainActivity'); await sleep(6);
  ok(/app\.akiletour/.test(sh("adb shell dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity' || true")), 'écran de l\'appli au premier plan');
  ok(sh('adb shell pidof app.akiletour') !== '', 'appli lancée');
  sh('adb exec-out screencap -p > e2e-out/accueil.png');
  ok(fs.statSync('e2e-out/accueil.png').size > 8000, 'capture non vide');
  const log = sh('adb logcat -d -b crash,main -s AndroidRuntime:E ActivityManager:I *:F');
  ok(!/FATAL EXCEPTION/.test(log), 'aucun plantage dans le journal');
  sh('adb shell input keyevent KEYCODE_BACK'); await sleep(2);
  const top = sh("adb shell dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity' || true");
  ok(!/app\.akiletour/.test(top), 'retour depuis l\'accueil quitte l\'écran de l\'appli');
  if (upd && fs.existsSync(upd)) { sh(`adb install -r ${upd}`); ok(true, 'mise à jour par-dessus'); }
  console.log('Android E2E OK');
})().catch(e => { console.error(e.message); process.exit(1); });
