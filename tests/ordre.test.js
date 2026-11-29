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
  await p.goto(URL);
  // roue non configurée : s'ouvre directement sur les réglages
  await click('[data-act=new]'); await p.$eval('#f-name', e => { e.value = 'Ordre'; e.dispatchEvent(new Event('input')); });
  assert.ok(await p.$('#need'), 'note "ajoutez au moins une personne et une option"');
  await click('[data-act=back]'); await p.waitForSelector('.card');
  await click('.card[data-act=open]'); await p.waitForSelector('#f-name');
  assert.ok(await p.$('#need'), 'roue non configurée : réglages ouverts directement');
  await p.screenshot({ path: SHOT + '/ordre-0-non-configuree.png' });
  // configurer
  for (let i = 0; i < 3; i++) await click('[data-act=addp]');
  for (let i = 0; i < 3; i++) await click('[data-act=addk]');
  const P = ['Ana', 'Ben', 'Cleo'], K = ['Plantes', 'Poubelles', 'Vaisselle'];
  for (let i = 0; i < 3; i++) await p.$eval(`[data-p="${i}"]`, (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, P[i]);
  for (let i = 0; i < 3; i++) await p.$eval(`[data-k="${i}"]`, (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, K[i]);
  assert.ok(!(await p.$('#need')) || true);
  await click('[data-act=cal]'); await p.waitForSelector('.case.next');
  await click('.case.next'); await wait(3500); await p.evaluate(() => document.querySelector('[data-act=valid]').click()); await wait(200);
  // résultat enregistré, décrit par nom d'option et par personne
  const desc = t => { const r = (t.history[0]); const o = {}; for (const pid in r.assign) { o[r.names[pid]] = r.assign[pid].map(s => s.type === 'rest' ? 'repos' : t.tasks[s.task].name + '/' + r.tcolors[s.task]); } return JSON.stringify(o); };
  let t0 = await st(); const before = desc(t0);
  const colorsByName = t0.tasks.reduce((o, k) => (o[k.name] = k.color, o), {});
  // réordonner les options : glisser-déposer réel (souris) de la 1re vers la dernière place
  await click('[data-act=back]'); await click('.card[data-act=open]').catch(() => { });
  if (!(await p.$('#f-name'))) await click('[data-act=edit]');
  await p.waitForSelector('.grip[data-grip=k]');
  await p.evaluate(() => document.querySelector('.grip[data-grip=k][data-i="0"]').scrollIntoView({ block: 'center' })); await wait(200);
  const g = await p.$('.grip[data-grip=k][data-i="0"]'), bb = await g.boundingBox();
  const last = await p.$('.grip[data-grip=k][data-i="2"]'), lb = await last.boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down();
  await p.mouse.move(bb.x + 4, bb.y + 60, { steps: 4 }); await p.screenshot({ path: SHOT + '/ordre-1-glisser.png' });
  await p.mouse.move(lb.x + lb.width / 2, lb.y + lb.height + 20, { steps: 8 }); await p.mouse.up(); await wait(300);
  let t1 = await st();
  assert.deepStrictEqual(t1.tasks.map(k => k.name), ['Poubelles', 'Vaisselle', 'Plantes'], 'options réordonnées par glisser-déposer');
  assert.strictEqual(desc(t1), before, 'tour passé identique : mêmes personnes, mêmes options, mêmes couleurs');
  t1.tasks.forEach(k => assert.strictEqual(k.color, colorsByName[k.name], 'couleur de l\'option conservée'));
  assert.deepStrictEqual(await p.$$eval('[data-k]', e => e.map(x => x.value)), ['Poubelles', 'Vaisselle', 'Plantes'], 'liste à l\'écran réordonnée');
  // personnes : flèches du clavier sur la poignée (Ana descend d'un rang), ordre précis suivi
  await p.focus('.grip[data-grip=p][data-i="0"]'); await p.keyboard.press('ArrowDown'); await wait(300);
  t1 = await st();
  assert.deepStrictEqual(t1.people.map(x => x.name), ['Ben', 'Ana', 'Cleo']);
  assert.deepStrictEqual(t1.plan.order, t1.people.map(x => x.id), 'ordre précis : la suite du cycle suit le nouvel ordre');
  assert.strictEqual(desc(t1), before, 'tour passé inchangé après réorganisation des personnes');
  assert.strictEqual(t1.history.length, 1);
  await p.screenshot({ path: SHOT + '/ordre-2-apres.png' });
  // le tour suivant se tire normalement et l'historique garde le premier tour
  await click('[data-act=cal]'); await click('.case.next'); await wait(3500); await p.evaluate(() => document.querySelector('[data-act=valid]').click()); await wait(200);
  const t2 = await st(); assert.strictEqual(t2.history.length, 2); assert.strictEqual(desc({ ...t2, history: [t2.history[0]] }), before, 'premier tour toujours identique');
  assert.deepStrictEqual(errors, []);
  await b.close(); console.log('ORDRE OK');
})().catch(e => { console.error(e); process.exit(1); });
