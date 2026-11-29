/* Captures du volet ouvert : grille 5 colonnes (412 px, 5 colonnes comme le téléphone de l'utilisateur) en mode tours et en mode dates. */
const puppeteer = require('puppeteer-core'); const path = require('path'); const assert = require('node:assert');
const URL = 'file://' + path.resolve(__dirname, '../app/src/main/assets/index.html');
const SHOT = process.env.SHOTS || path.resolve(__dirname, '../shots'); require('fs').mkdirSync(SHOT, { recursive: true });
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const p = await b.newPage(); await p.setViewport({ width: 412, height: 880, deviceScaleFactor: 2 });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const click = async sel => { await p.waitForSelector(sel); await p.click(sel); await wait(150); };
  await p.goto(URL);
  await p.evaluate(() => { window.__fakeNow = new Date('2026-11-11T10:00:00').getTime(); });
  for (const mode of ['n', 'd']) {
    await click('[data-act=new]');
    await p.$eval('#f-name', (e, m) => { e.value = m === 'n' ? 'Tours' : 'Dates'; e.dispatchEvent(new Event('input')); }, mode);
    for (let i = 0; i < 3; i++) await click('[data-act=addp]');
    for (let i = 0; i < 3; i++) await click('[data-act=addk]');
    if (mode === 'd') { await p.select('#f-cal', 'd'); await wait(200); await p.$eval('#f-start', e => { e.value = '2026-11-01'; e.dispatchEvent(new Event('change')); }); }
    else { await p.$eval('#f-cases', e => { e.value = '31'; e.dispatchEvent(new Event('change')); }); }
    await click('[data-act=cal]');
    await p.evaluate((m) => { const s = window.__ak.state(); const t = s.tours[s.tours.length - 1]; const n = m === 'n' ? 10 : 10; for (let i = 0; i < n; i++) t.opened[i] = { n: i }; }, mode);
    await p.evaluate(() => (document.querySelector('[data-act=back]') || document.body).click()); await wait(200);
    await p.evaluate((m) => { const cs = [].slice.call(document.querySelectorAll('[data-act=open]')); cs[m === 'n' ? 0 : cs.length - 1].click(); }, mode); await wait(200);
    await wait(300);
    await p.screenshot({ path: `${SHOT}/volet-5col-${mode === 'n' ? 'tours' : 'dates'}.png` });
    const n = await p.$$eval('.case.open .in svg.sur', x => x.length); assert.ok(n >= 10, 'dessins derrière les volets : ' + n);
    await p.evaluate(() => (document.querySelector('[data-act=back]') || document.body).click()); await wait(200);
  }
  assert.deepStrictEqual(errors, []); await b.close(); console.log('VOLET OK');
})().catch(e => { console.error(e); process.exit(1); });
