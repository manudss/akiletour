const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert');
const URL = 'file://' + path.resolve(__dirname, '../app/src/main/assets/index.html');
const SHOT = process.env.SHOTS || path.resolve(__dirname, '../shots');
require('fs').mkdirSync(SHOT, { recursive: true });
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const p = await b.newPage(); await p.setViewport({ width: 390, height: 800, deviceScaleFactor: 2 });
  const errors = []; p.on('pageerror', e => errors.push(String(e))); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const click = async sel => { await p.waitForSelector(sel); await p.click(sel); await new Promise(r => setTimeout(r, 150)); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const day = (d) => p.evaluate(x => { window.__fakeNow = x; }, new Date(d + 'T10:00:00').getTime());
  await day('2026-11-10');
  await p.goto(URL);
  await p.evaluate(() => { window.__fakeNow = new Date('2026-11-10T10:00:00').getTime(); });
  await click('[data-act=new]');
  await p.$eval('#f-name', e => { e.value = 'Vaisselle'; e.dispatchEvent(new Event('input')); });
  for (let i = 0; i < 3; i++) await click('[data-act=addp]');
  for (let i = 0; i < 2; i++) await click('[data-act=addk]');
  await p.select('#f-cal', 'd'); await wait(200);
  assert.strictEqual(await p.$eval('#f-start', e => e.value), '2026-11-10');
  assert.ok(!(await p.$('#f-cases')), 'pas de nombre de cases en mode dates');
  await click('[data-act=cal]');
  const st = async () => p.$$eval('.dgrid .case', cs => cs.map(c => c.className + '|' + c.getAttribute('aria-label')));
  let cs = await st();
  assert.strictEqual(cs.filter(c => c.includes('next')).length, 1, 'une seule case ouvrable');
  assert.ok(cs.some(c => c.startsWith('case dc next') && c.includes('10 novembre, à ouvrir')));
  // un jour futur reste verrouillé
  await p.click('.dgrid .case[data-d="2026-11-12"]'); await wait(100);
  assert.ok(!(await p.$('#wheelbox, #bigcase')), 'jour futur non ouvrable');
  const kids = await p.$$eval('.dgrid > *', e => e.map(x => x.tagName + ':' + x.textContent.trim()));
  assert.strictEqual(kids.length, 7 + 6 + 30, 'aucun élément hors grille'); assert.strictEqual(kids.filter(k => k.startsWith('BUTTON')).length, 30);
  assert.strictEqual(await p.$$eval('.dgrid .case', e => e.filter(c => /^\d+$/.test(c.textContent.trim())).length), 30);
  await p.screenshot({ path: SHOT + '/cal-1-jour1.png' });
  // ouvrir la case du jour et valider
  await click('.dgrid .case.next'); await wait(3500);
  await p.waitForSelector('[data-act=valid]'); await p.screenshot({ path: SHOT + '/cal-2-tirage.png' });
  await p.evaluate(() => document.querySelector('[data-act=valid]').click()); await wait(200);
  // jour 2 : on saute le 11 et le 12 (non ouverts), on revient le 13
  await p.evaluate(() => { window.__fakeNow = new Date('2026-11-13T10:00:00').getTime(); }); await click('[data-act=cal]').catch(() => {});
  await p.evaluate(() => document.querySelector('[data-act=cal]') && 0);
  cs = await p.$$eval('.dgrid .case', cs => cs.map(c => c.getAttribute('data-d') + '|' + c.className));
  await p.evaluate(() => { const b = document.querySelector('[data-act=back]'); b && b.click(); });
  await wait(200);
  await p.evaluate(() => { const c = document.querySelector('[data-act=open]'); c && c.click(); }); await wait(200);
  await p.evaluate(() => { const c = document.querySelector('[data-act=cal]'); c && c.click(); }); await wait(200);
  cs = await p.$$eval('.dgrid .case', cs => cs.map(c => c.getAttribute('data-d') + '|' + c.className));
  const g = d => cs.find(c => c.startsWith(d)) || '';
  assert.ok(g('2026-11-10').includes('open'), 'jour 1 ouvert');
  assert.ok(g('2026-11-11').includes('missed') && !g('2026-11-11').includes('open'), 'jour 11 ignoré reste fermé');
  assert.ok(g('2026-11-12').includes('missed'), 'jour 12 ignoré reste fermé');
  assert.ok(g('2026-11-13').includes('next'), 'jour 13 ouvrable');
  await p.click('.dgrid .case[data-d="2026-11-11"]'); await wait(100);
  assert.ok(!(await p.$('#bigcase')), 'jour passé non ouvrable');
  await p.screenshot({ path: SHOT + '/cal-3-jours-sautes.png' });
  await click('.dgrid .case[data-d="2026-11-13"]'); await wait(3500);
  await p.waitForSelector('[data-act=valid]'); await p.evaluate(() => document.querySelector('[data-act=valid]').click()); await wait(200);
  // la rotation continue : 2 tours validés, indices 0 et 3
  console.log(await p.evaluate(() => { const t = JSON.parse(localStorage.getItem('akiletour.v1')).tours[0]; return JSON.stringify({o: Object.keys(t.opened), h: t.history.length, v: Object.values(t.opened).map(r => r.validated)}); }));
  const hist = await p.evaluate(() => JSON.parse(localStorage.getItem('akiletour.v1')).tours[0].history.map(h => h.n));
  assert.deepStrictEqual(hist, [0, 3]);
  // navigation entre mois, sans fin
  for (let i = 0; i < 14; i++) await click('[data-act=mnext]');
  assert.ok((await p.$eval('#monthname', e => e.textContent)).toLowerCase().includes('janvier 2028'));
  await p.screenshot({ path: SHOT + '/cal-4-mois-futur.png' });
  await click('[data-act=mtoday]'); assert.ok((await p.$eval('#monthname', e => e.textContent)).toLowerCase().includes('novembre 2026'), 'retour au mois actuel'); assert.ok(!(await p.$('[data-act=mtoday]')));
  // réglages : le type est verrouillé avec des cases ouvertes
  await click('[data-act=edit]');
  assert.ok(await p.$eval('#f-cal', e => e.disabled));
  // annuler le dernier tour : pas proposé si le jour n'est plus aujourd'hui
  await click('[data-act=cal]'); await click('[data-act=hist]'); await wait(200);
  assert.ok(await p.$('[data-act=undo]'), 'annuler possible le jour même');
  await p.evaluate(() => { window.__fakeNow = new Date('2026-11-14T10:00:00').getTime(); }); await click('[data-act=cal]'); await click('[data-act=hist]'); await wait(200);
  assert.ok(!(await p.$('[data-act=undo]')), 'annuler interdit pour un jour passé');
  // l'historique affiche des dates
  await click('[data-act=cal]'); await click('[data-act=hist]'); await wait(200);
  const txt = await p.evaluate(() => document.body.innerText);
  assert.ok(/novembre/.test(txt) && !/Case \d/.test(txt), 'dates dans l\'historique');
  await p.screenshot({ path: SHOT + '/cal-5-historique.png' });
  assert.deepStrictEqual(errors, []);
  await b.close(); console.log('CAL OK');
})().catch(e => { console.error(e); process.exit(1); });
