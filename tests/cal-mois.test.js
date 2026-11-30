/* Calendrier par dates : changement de jour à cheval sur deux mois ou deux années.
 * Prouve la cause de l'échec « ancien jour toujours ouvert » du test Android en fin de mois :
 * la grille n'affiche que le mois de la vue, donc après un saut de +3 jours le jour d'origine est absent
 * tant qu'on n'est pas revenu au mois précédent. Les assertions métier (jour ouvert conservé, jours sautés
 * fermés, nouveau jour ouvrable) sont les mêmes pour tous les cas. */
const puppeteer = require('puppeteer-core'), path = require('path'), assert = require('node:assert');
const { versMoisDe, plusJours } = require('./cal-nav.js');
const URL = 'file://' + path.resolve(__dirname, '../app/src/main/assets/index.html');
// [jour d'origine, mois différent après +3 jours ? (calculé ci-dessous et vérifié)]
const CAS = ['2026-11-10', '2026-11-29', '2026-11-30', '2026-12-30', '2026-12-31', '2027-02-26', '2028-02-27'];
// Dates en jeu, vérifiées par calcul indépendant de l'appli.
assert.strictEqual(plusJours('2026-11-30', 3), '2026-12-03');
assert.strictEqual(plusJours('2026-11-29', 3), '2026-12-02');
assert.strictEqual(plusJours('2026-12-30', 3), '2027-01-02');
assert.strictEqual(plusJours('2026-12-31', 3), '2027-01-03');
assert.strictEqual(plusJours('2027-02-26', 3), '2027-03-01');   // 2027 : février de 28 jours
assert.strictEqual(plusJours('2028-02-27', 3), '2028-03-01');   // 2028 bissextile : 28, 29, puis 1er mars
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  let fails = 0; const ok = (c, m) => { if (c) console.log('ok:', m); else { fails++; console.log('ECHEC:', m); } };
  for (const d0 of CAS) {
    const d3 = plusJours(d0, 3), mid = plusJours(d0, 1), autreMois = d0.slice(0, 7) !== d3.slice(0, 7), tag = d0 + ' -> ' + d3;
    const ctx = await b.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: 390, height: 800 });
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    const click = async sel => { await p.waitForSelector(sel); await p.click(sel); await wait(150); };
    const fake = d => p.evaluate(x => { window.__fakeNow = x; }, new Date(d + 'T10:00:00').getTime());
    const cell = async d => p.evaluate(x => { const e = document.querySelector('.dgrid .case[data-d="' + x + '"]'); return e ? e.className : 'absent'; }, d);
    await p.goto(URL); await fake(d0);
    await click('[data-act=new]');
    await p.$eval('#f-name', e => { e.value = 'Cal fin de mois'; e.dispatchEvent(new Event('input')); });
    for (let i = 0; i < 3; i++) await click('[data-act=addp]');
    for (let i = 0; i < 2; i++) await click('[data-act=addk]');
    await p.select('#f-cal', 'd'); await wait(200);
    await click('[data-act=cal]');
    await click('.dgrid .case.next'); await wait(3500);
    await p.waitForSelector('[data-act=valid]'); await p.evaluate(() => document.querySelector('[data-act=valid]').click()); await wait(200);
    ok(/open/.test(await cell(d0)), tag + ' : jour d\'origine ouvert et validé');
    // Changement de jour réel : +3 jours, retour à la liste, réouverture de la roue puis du calendrier.
    await fake(d3);
    await p.evaluate(() => { const x = document.querySelector('[data-act=back]'); x && x.click(); }); await wait(200);
    await p.evaluate(() => { const c = document.querySelector('[data-act=open]'); c && c.click(); }); await wait(200);
    await p.evaluate(() => { const c = document.querySelector('[data-act=cal]'); c && c.click(); }); await wait(200);
    const nom = (await p.$eval('#monthname', e => e.textContent)).toLowerCase();
    const absentAvant = await cell(d0);
    // CAUSE : sur un saut à cheval sur deux mois, la grille (mois de d3) ne contient pas d0.
    ok(autreMois ? absentAvant === 'absent' : absentAvant !== 'absent', tag + ' : jour d\'origine ' + (autreMois ? 'absent' : 'présent') + ' de la grille du mois affiché (« ' + nom + ' »)');
    // Remède du test : revenir au mois d'origine avant de contrôler le jour d'origine (assertion métier inchangée).
    ok(await versMoisDe(d0, { cell, prev: () => click('[data-act=mprev]'), wait: s => wait(s * 1000) }), tag + ' : retour au mois du jour d\'origine');
    ok(/open/.test(await cell(d0)), tag + ' : ancien jour toujours ouvert');
    if (await p.$('[data-act=mtoday]')) await click('[data-act=mtoday]');
    await versMoisDe(mid, { cell, prev: () => click('[data-act=mprev]'), wait: s => wait(s * 1000) });
    ok(/missed/.test(await cell(mid)) && !/open/.test(await cell(mid)), tag + ' : jour sauté fermé et grisé');
    if (await p.$('[data-act=mtoday]')) await click('[data-act=mtoday]');
    ok(/ next/.test(await cell(d3)), tag + ' : nouveau jour ouvrable');
    ok(errs.length === 0, tag + ' : aucune erreur de page ' + errs.join(','));
    await p.close(); await ctx.close();
  }
  await b.close();
  if (fails) { console.log('ECHEC: ' + fails + ' contrôle(s)'); process.exit(1); }
  console.log('Calendrier fin de mois OK');
})().catch(e => { console.error('ECHEC:', e); process.exit(1); });
