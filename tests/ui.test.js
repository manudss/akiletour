const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const URL = 'file://' + path.resolve(__dirname, '../app/src/main/assets/index.html');
const SHOT = process.env.SHOTS || path.resolve(__dirname, '../shots');
require('fs').mkdirSync(SHOT, { recursive: true });
(async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const p = await b.newPage(); await p.setViewport({ width: 390, height: 800, deviceScaleFactor: 2 });
  const errors = []; p.on('pageerror', e => errors.push(String(e))); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const click = async sel => { await p.waitForSelector(sel); await p.click(sel); };
  const shot = n => p.screenshot({ path: `${SHOT}/${n}.png` });
  await p.goto(URL);
  await shot('01-accueil-vide');
  await click('[data-act=new]');
  await p.waitForSelector('#f-name');
  await p.$eval('#f-name', e => { e.value = 'Douche du soir'; e.dispatchEvent(new Event('input')); });
  for (let i = 0; i < 5; i++) await click('[data-act=addp]');
  for (let i = 0; i < 3; i++) await click('[data-act=addk]');
  await p.$eval('[data-p="0"]', e => { e.value = 'Alice'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); });
  await shot('02-reglages');
  // clavier simulé (hauteur 330 px) : le champ ciblé doit rester visible au-dessus du clavier
  await p.evaluate(() => window.__kb(330));
  await p.focus('[data-p="2"]'); await new Promise(r => setTimeout(r, 400));
  const vis = await p.$eval('[data-p="2"]', e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, limit: innerHeight - 330 }; });
  assert.ok(vis.top >= 0 && vis.bottom <= vis.limit, 'champ visible au-dessus du clavier ' + JSON.stringify(vis));
  await shot('02b-clavier');
  await p.evaluate(() => window.__kb(0));
  await p.$eval('#f-cases', e => { e.value = '12'; e.dispatchEvent(new Event('change')); });
  await click('#f-cp'); await click('#f-cp'); await click('#f-cm');
  assert.strictEqual(await p.$eval('#f-cases', e => e.value), '13', 'boutons + et - changent le nombre de cases');
  assert.strictEqual(await p.evaluate(() => window.__ak.state().tours[0].cases), 13);
  await shot('02c-cases-boutons');
  await p.$eval('#f-cases', e => { e.value = '12'; e.dispatchEvent(new Event('change')); });
  await click('[data-act=theme][data-i="7"]');
  await click('[data-act=cal]');
  await p.waitForSelector('.grid');
  assert.strictEqual((await p.$$('.case')).length, 12);
  await shot('03-calendrier');
  // seule la case suivante s'ouvre
  await p.click('.case[data-i="3"]');
  assert.ok(await p.$('.grid'), 'case verrouillée ne s\'ouvre pas');
  await p.click('.case[data-i="0"]');
  await p.waitForSelector('#bigcase'); await shot('04-ouverture-volet');
  assert.ok(await p.$('#bigcase .in svg.sur'), 'le dessin surprise est derrière le volet pendant l\'ouverture');
  await new Promise(r => setTimeout(r, 450)); await shot('04b-ouverture-milieu');
  await new Promise(r => setTimeout(r, 700)); await shot('04c-ouverture-volet-ouvert');
  await new Promise(r => setTimeout(r, 550)); await shot('05-roue-en-rotation');
  await new Promise(r => setTimeout(r, 3200)); await shot('06-roue-posee');
  await new Promise(r => setTimeout(r, 700));
  assert.strictEqual(await p.$$eval('#assign > li', x => x.filter(e => e.classList.contains('in')).length), 5, 'toutes les personnes affichées après l\'animation');
  const names = await p.$$eval('.wheel textPath', x => x.map(e => e.textContent));
  assert.strictEqual(names.length, 5);
  // couleurs : personnes (pastel) et tâches (vives) toutes distinctes, personnes et tâches jamais confondues
  const cols = await p.evaluate(() => { const st = window.__ak.state().tours[0]; return { p: st.people.map(x => x.color), k: st.tasks.map(x => x.color) }; });
  assert.strictEqual(new Set(cols.p).size, cols.p.length); assert.strictEqual(new Set(cols.k).size, cols.k.length);
  assert.ok(!cols.p.some(c => cols.k.includes(c)), 'palettes distinctes');
  await click('[data-act=abs]');  // la première personne est absente : la roue est recalculée sans elle
  await new Promise(r => setTimeout(r, 3200));
  assert.strictEqual((await p.$$eval('.wheel textPath', x => x.length)), 4, 'roue recalculée à 4 présents');
  const small = await p.$$eval('#assign .who small', x => x.map(e => e.textContent));
  assert.ok(small[0].startsWith('Absent'), 'le premier est absent');
  const dup = await p.$$eval('.wheel textPath', x => x.map(e => e.textContent));
  assert.strictEqual(new Set(dup).size, dup.length, 'pas de nom en double sur l\'anneau (3 tâches, 4 présents)');
  await shot('07-liste-absent');
  // tout le monde absent, puis retour
  const nb = (await p.$$('[data-act=abs]')).length;
  for (let i = 1; i < nb; i++) { await p.evaluate(i => document.querySelectorAll('[data-act=abs]')[i].click(), i); await new Promise(r => setTimeout(r, 100)); }
  assert.ok((await p.$eval('#wheelbox', e => e.textContent)).includes('Tout le monde est absent'));
  await shot('07b-tous-absents');
  await p.evaluate(() => document.querySelectorAll('[data-act=abs]')[1].click());
  await new Promise(r => setTimeout(r, 200));
  await p.evaluate(() => document.querySelectorAll('[data-act=abs]')[2].click());
  await new Promise(r => setTimeout(r, 3200));
  const first = await p.$$eval('#assign .who small', x => x.map(e => e.textContent));
  await click('[data-act=valid]');
  await p.waitForSelector('.grid');
  assert.ok(await p.$('.case.open'));
  await shot('08-calendrier-ouvert');
  // persistance : rechargement
  await p.reload(); await p.waitForSelector('.card'); await click('.card');
  await p.waitForSelector('.case.open');
  // rouvrir la même case : même résultat
  await p.click('.case[data-i="0"]'); await p.waitForSelector('#assign');
  const again = await p.$$eval('#assign .who small', x => x.map(e => e.textContent));
  assert.deepStrictEqual(again, first.map(s => s));
  await click('[data-act=cal]');
  // tour suivant
  await p.click('.case[data-i="1"]'); await p.waitForSelector('#assign');
  await new Promise(r => setTimeout(r, 4500));
  await click('[data-act=valid]');
  await p.waitForSelector('.grid');
  await click('[data-act=hist]'); await p.waitForSelector('.tiles'); await shot('09-historique');
  assert.strictEqual((await p.$$('.pbar')).length, 5, 'une barre par personne');
  assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'historique sans débordement horizontal');
  const absentCol = await p.$eval('.pbar .pn', x => x.textContent); assert.ok(/1 absence\b/.test(absentCol), 'absence comptée une fois : ' + absentCol);
  // cohérence des totaux : donut, légende, barres et historique viennent des mêmes tours validés
  { const r = await p.evaluate(() => {
      const t = window.__ak.state().tours[0]; let exp = 0, expAbsentSlots = 0, perTour = [];
      t.history.forEach(h => { let c = 0; Object.keys(h.assign).forEach(pid => { const n = h.assign[pid].filter(x => x.type === 'task').length; if ((h.absent || []).indexOf(pid) >= 0) expAbsentSlots += n; else c += n; }); exp += c; perTour.push(c); });
      const donut = Number(document.querySelector('.donutbox svg text').textContent);
      const leg = [...document.querySelectorAll('.donutbox .leg li b')].map(b => Number(b.textContent));
      const bars = [...document.querySelectorAll('.pbar .bar span[title]')].filter(x => !/^Repos/.test(x.title)).map(x => Number(x.textContent));
      return { exp, expAbsentSlots, perTour, donut, legSum: leg.slice(0, t.tasks.length).reduce((a, b) => a + b, 0), barSum: bars.reduce((a, b) => a + b, 0), tours: t.history.length, opts: t.tasks.length };
    });
    console.log('totaux historique : ' + JSON.stringify(r));
    assert.strictEqual(r.donut, r.exp, 'donut = attributions validées');
    assert.strictEqual(r.legSum, r.exp, 'légende = donut'); assert.strictEqual(r.barSum, r.exp, 'barres = donut');
    assert.strictEqual(r.expAbsentSlots, 0, 'une personne absente n\'a aucune part attribuée'); }
  // annuler le dernier tour
  await click('[data-act=undo]'); await click('[data-dlg="1"]');
  await p.waitForSelector('.tiles');
  assert.strictEqual((await p.$$('.list li')).length, 1);
  // export
  await click('[data-act=cal]'); await p.waitForSelector('.grid');
  await click('[data-act=back]'); await p.waitForSelector('[data-act=io]');
  const nBefore = await p.evaluate(() => window.__ak.state().tours.length);
  await shot('09-accueil-pastel');
  await click('[data-act=io]'); await p.waitForSelector('[data-dlg="1"]'); await shot('10a-export-import-menu');
  await click('[data-dlg="1"]'); await p.waitForSelector('#io');
  const dump = await p.$eval('#io', e => e.value); assert.ok(JSON.parse(dump).tours.length === nBefore);
  assert.ok(!('known' in JSON.parse(dump)), 'la liste des prénoms déjà saisis n\'est pas exportée');
  await shot('10-export');
  // modèle anonymisé : ni historique ni prénoms
  const pnames = await p.evaluate(() => window.__ak.state().tours.flatMap(t => t.people.map(x => x.name)));
  await p.click('[name=exm][value=model]');
  assert.ok(await p.$eval('#ex-anon', e => e.checked), 'Modèle active l\'anonymisation par défaut');
  assert.ok(await p.$eval('#ex-warn', e => e.textContent.includes('relisez')), 'avertissement textes libres');
  const anon = await p.$eval('#io', e => e.value);
  pnames.filter(n => n.length > 2 && !/^Personne \d+$/.test(n)).forEach(n => assert.ok(!anon.includes(n), 'fuite du prénom ' + n));
  assert.ok(JSON.parse(anon).tours.every(t => t.history.length === 0 && Object.keys(t.opened).length === 0), 'modèle sans historique');
  await shot('10b-export-modele-anonyme');
  // aucune carte cochée : message, pas de texte
  await p.$$eval('[data-ex]', x => x.forEach(e => e.click()));
  assert.strictEqual(await p.$eval('#io', e => e.value), ''); assert.ok(await p.$eval('#ex-none', e => !e.hidden));
  await p.$$eval('[data-ex]', x => x.forEach(e => e.click()));
  // beaucoup de cartes : la boîte défile et les boutons restent atteignables
  await p.evaluate(() => { const s = window.__ak.state(), t0 = JSON.parse(JSON.stringify(s.tours[0])); for (let i = 0; i < 40; i++) { const c = JSON.parse(JSON.stringify(t0)); c.id = 'big' + i; c.name = 'Carte ' + i; s.tours.push(c); } });
  await click('[data-dlg="0"]'); await click('[data-dlg="1"]'); await p.waitForSelector('#io');
  const geo = await p.evaluate(() => { const b = [...document.querySelectorAll('[data-dlg]')].map(e => e.getBoundingClientRect()); const bodyEl = document.querySelector('.dlg>div>div:nth-child(2)'); return { maxBottom: Math.max(...b.map(r => r.bottom)), minTop: Math.min(...b.map(r => r.top)), h: innerHeight, scroll: bodyEl.scrollHeight > bodyEl.clientHeight }; });
  assert.ok(geo.maxBottom <= geo.h && geo.minTop >= 0 && geo.scroll, 'boutons visibles et liste défilante ' + JSON.stringify(geo));
  await shot('10d-export-beaucoup');
  await p.evaluate(n => { const s = window.__ak.state(); s.tours.length = n; }, nBefore);
  await p.reload(); await p.waitForSelector('.card');
  await click('[data-act=io]'); await click('[data-dlg="1"]'); await p.waitForSelector('#io'); await p.click('[name=exm][value=model]');
  await click('[data-dlg="0"]'); await click('[data-dlg="2"]'); await p.waitForSelector('#io-in'); await p.evaluate(d => { document.getElementById('io-in').value = d; }, await p.evaluate(() => JSON.stringify(window.__ak.state())));
  await click('[data-dlg="0"]'); await click('[data-dlg="0"]');
  await p.evaluate(() => 0);
  await click('[data-act=io]'); await click('[data-dlg="2"]'); await p.waitForSelector('#io-in');
  await p.evaluate(d => { document.getElementById('io-in').value = d; }, anon);
  // import : ajoute sans rien effacer, avec copie de sécurité
  await click('[data-dlg="0"]'); await click('[data-dlg="2"]'); await p.waitForSelector('#io-in');
  await p.$eval('#io-in', e => e.value = 'nimporte quoi'); await click('[data-dlg="1"]');
  assert.strictEqual((await p.$$('[data-im]')).length, 0, 'texte invalide refusé');
  await p.evaluate(d => { document.getElementById('io-in').value = d; }, anon);
  await click('[data-dlg="1"]'); await p.waitForSelector('[data-im]'); await shot('10c-import-choix');
  await click('[data-dlg="1"]'); await p.waitForSelector('.card');
  assert.strictEqual(await p.evaluate(() => window.__ak.state().tours.length), nBefore * 2, 'cartes ajoutées, aucune effacée');
  assert.ok(await p.evaluate(() => !!localStorage.getItem('akiletour.v1.backup')), 'copie de sécurité faite');
  assert.ok(await p.evaluate(() => !window.__ak.state().known.some(n => /^Personne \d+$/.test(n))), 'prénoms anonymes pas proposés');
  // annuler l'import
  await click('[data-act=io]'); await p.waitForSelector('[data-dlg="3"]'); await click('[data-dlg="3"]'); await click('[data-dlg="1"]');
  await p.waitForSelector('.card');
  assert.strictEqual(await p.evaluate(() => window.__ak.state().tours.length), nBefore, 'retour avant import');
  // prénoms déjà saisis proposés au nouveau tour (local, rien de pré-rempli par défaut)
  await click('[data-act=new]'); await p.waitForSelector('#f-name');
  assert.strictEqual((await p.$$('[data-p]')).length, 0, 'aucun prénom pré-rempli');
  assert.deepStrictEqual(await p.$$eval('[data-act=sugg]', x => x.map(e => e.dataset.n)), ['Alice']);
  await click('[data-act=sugg]');
  assert.strictEqual((await p.$$eval('[data-p]', x => x.map(e => e.value))).join(), 'Alice');
  assert.strictEqual((await p.$$('[data-act=sugg]')).length, 0, 'pas de doublon proposé');
  await p.reload(); await p.waitForSelector('.card');
  assert.deepStrictEqual(await p.evaluate(() => window.__ak.state().known), ['Alice'], 'liste gardée après rechargement');
  // suppression d'un tour : le prénom reste proposé
  await p.evaluate(() => { const s = window.__ak.state(); s.tours = [s.tours[0]]; localStorage.setItem('akiletour.v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForSelector('.card');
  assert.deepStrictEqual(await p.evaluate(() => window.__ak.state().known), ['Alice']);
  // pages d'explications et de confidentialité : s'ouvrent, se ferment, ne modifient pas les données
  { const before = await p.evaluate(() => localStorage.getItem('akiletour.v1'));
    await click('[data-act=help]'); await p.waitForSelector('.dlg, dialog, .modal', { timeout: 2000 }).catch(() => {});
    assert.ok(/Comment ça marche/.test(await p.evaluate(() => document.body.innerText)), 'page explications');
    await shot('12-aide'); await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Fermer'); b && b.click(); });
    await click('[data-act=privacy]');
    const tx = await p.evaluate(() => document.body.innerText);
    assert.ok(/Confidentialité/.test(tx) && /Internet/.test(tx) && /Modèle/.test(tx), 'page confidentialité');
    await shot('13-confidentialite'); await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Fermer'); b && b.click(); });
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('akiletour.v1')), before, 'les pages ne changent pas les données'); }
  // desktop
  await p.setViewport({ width: 1100, height: 800 }); await shot('11-bureau');
  assert.deepStrictEqual(errors, []);
  await b.close();
  console.log('UI OK');
})().catch(e => { console.error(e); process.exit(1); });
