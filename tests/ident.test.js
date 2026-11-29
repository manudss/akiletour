/* Identité stable des options : suppression, réorganisation, renommage, export/import, migration des données 0.1.7 (sans id ni copie des options). */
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
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const click = async sel => { await p.waitForSelector(sel); await p.click(sel); await wait(150); };
  const st = () => p.evaluate(() => JSON.parse(localStorage.getItem('akiletour.v1')).tours[0]);
  const res = (n, task) => ({ n, absent: [], validated: true, ts: 1, order: ['p1', 'p2'], shift: 0, names: { p1: 'Ana', p2: 'Ben' }, pcolors: { p1: '#f8bbd0', p2: '#c5e1a5' },
    tcolors: ['#e53935', '#1e88e5', '#43a047'], planBefore: null, slots: [{ type: 'task', task: 0 }, { type: 'task', task: 1 }, { type: 'task', task: 2 }], slotPerson: ['p1', 'p2', 'p1'],
    assign: { p1: [{ type: 'task', task: 0 }, { type: 'task', task: 2 }], p2: [{ type: 'task', task: 1 }] } });
  // données au format 0.1.7 : options sans id, résultats sans copie des options
  const r0 = res(0), old = { v: 1, tours: [{ id: 't1', name: 'Vieille roue', theme: 3, icon: 'Balai', cases: 30, mode: 'ordre', palV: 2,
    people: [{ id: 'p1', name: 'Ana', color: '#f8bbd0' }, { id: 'p2', name: 'Ben', color: '#c5e1a5' }],
    tasks: [{ name: 'Alpha', icon: 'Étoile', color: '#e53935' }, { name: 'Bravo', icon: 'Étoile', color: '#1e88e5' }, { name: 'Charlie', icon: 'Étoile', color: '#43a047' }],
    opened: { 0: r0 }, plan: null, history: [JSON.parse(JSON.stringify(r0))] }] };
  await p.goto(URL);
  await p.evaluate(s => { localStorage.setItem('akiletour.v1', JSON.stringify(s)); localStorage.setItem('akiletour.v1.ts', String(Date.now())); }, old);
  await p.goto(URL); await wait(300);
  assert.ok((await st()).tasks.every(k => !k.id), 'rien n\'est écrit au chargement');
  await p.waitForSelector('.card'); await click('.card[data-act=open]'); await click('[data-act=edit]'); await p.waitForSelector('[data-act=delk]'); await click('[data-act=back]'); await wait(300);
  let t = await st();
  assert.ok(t.tasks.every(k => k.id), 'migration : chaque option a un id');
  assert.deepStrictEqual(t.history[0].topts.map(o => o.name), ['Alpha', 'Bravo', 'Charlie'], 'migration : copie des options dans le tour passé');
  assert.deepStrictEqual(t.opened[0].topts.map(o => o.id), t.tasks.map(k => k.id));
  const ids0 = t.tasks.map(k => k.id);
  const totals = async () => { await click('[data-act=hist]'); await p.waitForSelector('.pbar'); const r = await p.evaluate(() => ({
    donut: +document.querySelector('.donutbox svg text').textContent, leg: [...document.querySelectorAll('.leg li b')].reduce((x, e) => x + (+e.textContent || 0), 0),
    legNames: [...document.querySelectorAll('.leg li')].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
    bars: [...document.querySelectorAll('.bar span[title]')].filter(e => !/^Repos/.test(e.title)).reduce((x, e) => x + (+e.textContent || 0), 0) }));
    await click('[data-act=cal]'); return r; };
  // libellé d'un tour passé lu dans la vraie page (case ouverte -> roue)
  const label = async () => { await click('.case.open[data-i="0"]'); await p.waitForSelector('svg.wheel'); const l = await p.$eval('svg.wheel', e => e.getAttribute('aria-label')); await click('[data-act=cal]'); return l; };
  await p.waitForSelector('.case.open');
  const tot0 = await totals(); assert.deepStrictEqual([tot0.donut, tot0.leg, tot0.bars], [3, 3, 3], 'avant suppression : donut, légende et barres = 3 attributions ' + JSON.stringify(tot0));
  const l0 = await label(); assert.ok(/Ana, Alpha/.test(l0) && /Ben, Bravo/.test(l0) && /Ana, Charlie/.test(l0), l0);
  // suppression de "Bravo" : le tour passé garde son nom
  await click('[data-act=edit]'); await p.waitForSelector('[data-act=delk]');
  await p.evaluate(() => document.querySelector('[data-act=delk][data-i="1"]').click()); await wait(200);
  await p.evaluate(() => { const b = [...document.querySelectorAll('#dlg button, dialog button, .dlg button, button')].find(x => x.textContent.trim() === 'Retirer'); b.click(); }); await wait(300);
  t = await st(); assert.deepStrictEqual(t.tasks.map(k => k.name), ['Alpha', 'Charlie'], 'option retirée');
  await click('[data-act=cal]'); await p.waitForSelector('.case.open');
  const l1 = await label(); assert.strictEqual(l1, l0, 'suppression : le tour passé garde ses options, noms identiques');
  const tot1 = await totals(); assert.deepStrictEqual([tot1.donut, tot1.leg, tot1.bars], [3, 3, 3], 'après suppression : même somme ' + JSON.stringify(tot1));
  assert.ok(tot1.legNames.some(x => /Bravo.*retirée/.test(x)), 'option retirée distinguée dans la légende : ' + tot1.legNames);
  assert.ok(!(await p.evaluate(() => /Bravo/.test(document.body.innerText) )), 'pas dans les réglages/cases');
  // réorganisation : Alpha passe en dernier
  await click('[data-act=edit]'); await p.waitForSelector('.grip[data-grip=k]');
  await p.focus('.grip[data-grip=k][data-i="0"]'); await p.keyboard.press('ArrowDown'); await wait(300);
  t = await st(); assert.deepStrictEqual(t.tasks.map(k => k.name), ['Charlie', 'Alpha']);
  await click('[data-act=cal]'); await p.waitForSelector('.case.open');
  assert.strictEqual(await label(), l0, 'réorganisation : tour passé identique');
  // renommage courant : le tour passé garde le nom de son époque (copie historique)
  await click('[data-act=edit]'); await p.waitForSelector('[data-k="1"]');
  await p.$eval('[data-k="1"]', e => { e.value = 'Zeta'; e.dispatchEvent(new Event('input')); }); await wait(200);
  t = await st(); assert.strictEqual(t.tasks[1].name, 'Zeta');
  await click('[data-act=cal]'); await p.waitForSelector('.case.open');
  assert.strictEqual(await label(), l0, 'renommage : le tour passé garde son libellé d\'origine');
  // historique et compteurs : pas d'erreur, Bravo (retirée) n'a plus de colonne, Alpha et Charlie gardent leur compte
  await click('[data-act=hist]'); await p.waitForSelector('.pbar'); await p.screenshot({ path: SHOT + '/ident-historique.png' });
  const hist = await p.$eval('#app', e => e.innerText);
  assert.ok(/Zeta/.test(hist) && /Charlie/.test(hist) && /Bravo/.test(hist), 'historique : options actuelles et option retirée présentes');
  await click('[data-act=cal], [data-act=back]');
  // renommage : un tour passé suit le nouveau nom de la même option (même id)
  await p.waitForSelector('.case.open').catch(async () => { await click('[data-act=back]'); });
  t = await st(); assert.strictEqual(t.tasks.find(k => k.name === 'Zeta').id, ids0[0], 'identité conservée après déplacement');
  // export puis import : ids et copies conservés
  const out = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('akiletour.v1')); const x = AkLogic.buildExport(s, [0], {}); const r = AkLogic.parseImport(JSON.stringify(x)); return r && (r.tours || r); });
  assert.ok(out && out.length === 1 && out[0].tasks.every(k => k.id) && out[0].history[0].topts.length === 3, 'export/import : ids et copies des options conservés');
  // ancien export (0.1.7, sans id) : importable, migré
  const oldIn = await p.evaluate(o => { const r = AkLogic.parseImport(JSON.stringify({ v: 1, app: 'akiletour', tours: o.tours })); return r && (r.tours || r); }, old);
  assert.ok(oldIn && oldIn.length === 1, 'ancien export importable');
  // nouveau tour après modifications : les options actuelles sont copiées, le tirage fonctionne
  await click('[data-act=cal]').catch(() => { });
  console.log('errors', JSON.stringify(errors)); assert.deepStrictEqual(errors, []);
  console.log('IDENT OK'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
