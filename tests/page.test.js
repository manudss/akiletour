/* Page de présentation (docs/index.html) : liens locaux, images, pas de débordement, claims vérifiables. */
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), assert = require('node:assert');
const DOCS = path.resolve(__dirname, '../docs'), URL = 'file://' + DOCS + '/index.html';
const html = fs.readFileSync(DOCS + '/index.html', 'utf8');
let fails = 0; const ok = (c, m) => { if (c) console.log('ok:', m); else { fails++; console.log('ECHEC:', m); } };
// Liens et images locaux : le fichier existe.
const locals = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map(m => m[1]).filter(x => !/^https?:/.test(x));
for (const f of new Set(locals)) ok(fs.existsSync(path.join(DOCS, f)), 'fichier local présent : ' + f);
// Les liens externes ne pointent que vers le dépôt de l'appli.
const ext = [...html.matchAll(/href="(https?:[^"]+)"/g)].map(m => m[1]);
ok(ext.length > 0 && ext.every(u => u.startsWith('https://github.com/manudss/akiletour')), 'liens externes : seulement le dépôt akiletour (' + ext.length + ')');
// Pas de fonction non livrée présentée comme faite.
ok(!/synchro|firebase|calendrier par dates/i.test(html), 'aucune fonction non livrée (synchro, Firebase, calendrier par dates) dans la page');
// Pas de numéro de version figé dans le HTML (il deviendrait faux à la prochaine release) : il vient de la dernière release.
ok(!/Version\s+\d/.test(html) && /releases\/latest/.test(html), 'aucun numéro de version écrit en dur dans la page');
// Alt de chaque image.
ok([...html.matchAll(/<img [^>]*>/g)].every(m => /alt="[^"]+"/.test(m[0])), 'chaque image a un texte alternatif');
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  for (const [n, w] of [['mobile', 360], ['mobile', 390], ['bureau', 1280]]) {
    const p = await b.newPage(); await p.setViewport({ width: w, height: 800 }); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('requestfailed', r => errs.push(r.url()));
    await p.goto(URL, { waitUntil: 'networkidle0' });
    await p.evaluate(() => document.querySelectorAll('img').forEach(i => { i.loading = 'eager'; }));
    await new Promise(r => setTimeout(r, 500));
    const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, broken: [...document.images].filter(i => !i.complete || !i.naturalWidth).length, h1: (document.querySelector('h1') || {}).textContent }));
    ok(r.over <= 0, `${n} ${w}px : pas de débordement horizontal (${r.over})`);
    ok(r.broken === 0, `${n} ${w}px : toutes les images chargées`);
    ok(errs.length === 0, `${n} ${w}px : aucune erreur de page ni de requête ${errs.join(',')}`);
    ok(r.h1 === 'Akiletour?', `${n} ${w}px : titre Akiletour?`);
    await p.close();
  }
  await b.close();
  if (fails) { console.error('ECHEC: ' + fails + ' vérification(s) de la page'); process.exit(1); }
  console.log('Page OK');
})().catch(e => { console.error('ECHEC:', e.message); process.exit(1); });
