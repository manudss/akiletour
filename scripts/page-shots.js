/* Régénère les trois captures de la page de présentation (docs/img) qui montrent des prénoms : reglages, roue-resultat, historique. Les trois autres (accueil, calendrier, export) n'affichent aucun prénom et ne sont pas touchées.
   Usage : CHROME=/usr/bin/google-chrome node scripts/page-shots.js [dossier de sortie, défaut /tmp/page-shots]
   Les prénoms sont fictifs et choisis hors de tout cercle familial réel. */
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const URL = 'file://' + path.resolve(__dirname, '../app/src/main/assets/index.html');
const OUT = process.argv[2] || '/tmp/page-shots';
const NOMS = ['Léa', 'Hugo', 'Inès', 'Paul', 'Camille'];
const wait = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const p = await b.newPage(); await p.setViewport({ width: 390, height: 800, deviceScaleFactor: 2 });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const click = async sel => { await p.waitForSelector(sel); await p.click(sel); await wait(150); };
  const shot = n => p.screenshot({ path: `${OUT}/${n}.png` });
  await p.goto(URL);
  await click('[data-act=new]'); await p.waitForSelector('#f-name');
  await p.$eval('#f-name', e => { e.value = 'Douche du soir'; e.dispatchEvent(new Event('input')); });
  for (let i = 0; i < 5; i++) await click('[data-act=addp]');
  for (let i = 0; i < 3; i++) await click('[data-act=addk]');
  for (let i = 0; i < NOMS.length; i++) await p.$eval(`[data-p="${i}"]`, (e, n) => { e.value = n; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, NOMS[i]);
  await p.$eval('#f-cases', e => { e.value = '12'; e.dispatchEvent(new Event('change')); });
  await click('[data-act=theme][data-i="7"]');
  await p.evaluate(() => { const h = [...document.querySelectorAll('*')].find(e => e.children.length === 0 && /^Personnes \(5\)/.test(e.textContent)); if (h) h.scrollIntoView(); window.scrollBy(0, -20); });
  await wait(300); await shot('reglages');
  await click('[data-act=cal]'); await p.waitForSelector('.grid'); await wait(300);
  await click('[data-act=back]'); await p.waitForSelector('[data-act=io]'); await wait(300);
  await click('[data-act=io]'); await p.waitForSelector('[data-dlg="1"]'); await wait(300);
  await p.evaluate(() => { const f = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Fermer'); if (f) f.click(); }); await wait(400);
  await click('.card'); await p.waitForSelector('.grid');
  await p.click('.case[data-i="0"]'); await p.waitForSelector('#bigcase'); await wait(5500); await p.waitForSelector('[data-act=valid]');
  await p.evaluate(() => window.scrollTo(0, 0)); await wait(300); await shot('roue-resultat');
  await click('[data-act=valid]'); await p.waitForSelector('.grid'); await wait(300);
  await p.click('.case[data-i="1"]'); await p.waitForSelector('#assign'); await wait(4500);
  await p.evaluate(() => document.querySelectorAll('[data-act=abs]')[3].click()); await wait(3500);
  await click('[data-act=valid]'); await p.waitForSelector('.grid'); await wait(300);
  await click('[data-act=hist]'); await p.waitForSelector('.tiles'); await wait(3500); await shot('historique');
  console.log(errors.length ? 'ERREURS ' + errors.join(' | ') : 'captures écrites dans ' + OUT);
  await b.close();
})().catch(e => { console.error('ECHEC', e); process.exit(1); });
