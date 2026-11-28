/* Captures de la roue (5 parts, dense, libellés longs) + contrôle des boîtes : pas de collision pictogramme/texte. */
const puppeteer = require('puppeteer-core'), path = require('path'), assert = require('node:assert');
const URL = 'file://' + path.resolve(__dirname, '../app/src/main/assets/index.html');
const OUT = process.env.SHOTS || path.resolve(__dirname, '../shots'); require('fs').mkdirSync(OUT, { recursive: true });
const ICONS = ['Balai', 'Cuisine', 'Roue', 'Plante', 'Gâteau', 'Piscine', 'Nuit', 'Manette', 'Étoile', 'Calendrier', 'Balai', 'Cuisine'];
const cases = { '5-parts': [5, 5, ['Vaisselle', 'Sortir les poubelles', 'Courses', 'Linge', 'Salle de bain']], 'dense-12': [12, 12, null], 'longs-8': [8, 8, ['Préparer le repas du soir', 'Ranger le salon', 'Arroser les plantes', 'Passer l’aspirateur', 'Nettoyer la cuisine', 'Vider le lave-vaisselle', 'Courses', 'Linge']] };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  for (const [name, [np, nt, labels]] of Object.entries(cases)) {
    const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); await p.setViewport({ width: 390, height: 800, deviceScaleFactor: 2 });
    await p.goto(URL);
    await p.evaluate((np, nt, labels, ICONS) => {
      const PAS = ['#ffcdd2', '#ffe0b2', '#fff59d', '#c8e6c9', '#b2ebf2', '#bbdefb', '#d1c4e9', '#f8bbd0', '#d7ccc8', '#b2dfdb', '#dcedc8', '#c5cae9'];
      const PAL = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#d81b60', '#6d4c41', '#00897b', '#7cb342', '#5c6bc0'];
      const t = { id: 't1', name: 'Test', theme: 5, icon: 'Balai', cases: 10, mode: 'ordre', opened: {}, plan: null, history: [],
        people: Array.from({ length: np }, (_, i) => ({ id: 'p' + i, name: 'Personne ' + (i + 1), color: PAS[i % 12] })),
        tasks: Array.from({ length: nt }, (_, i) => ({ name: labels ? labels[i] : 'Tâche ' + (i + 1), icon: ICONS[i % 12], color: PAL[i % 12] })) };
      localStorage.setItem('akiletour.v1', JSON.stringify({ v: 1, tours: [t], known: [] }));
    }, np, nt, labels, ICONS);
    await p.reload(); await p.waitForSelector('.card'); await p.click('.card'); await p.waitForSelector('.case[data-i="0"]'); await p.click('.case[data-i="0"]');
    await p.waitForSelector('svg.wheel'); await new Promise(r => setTimeout(r, 4500));
    const bad = await p.evaluate(() => {
      const out = [];
      document.querySelectorAll('svg.wheel > g:not(.spin)').forEach(g => {
        const ic = g.querySelector('g > g'), txt = [...g.querySelectorAll('text')]; if (!ic || !txt.length) return;
        const bi = ic.getBoundingClientRect(), bt = txt.map(t => t.getBoundingClientRect());
        const top = Math.min(...bt.map(r => r.top));
        if (top - bi.bottom < 2) out.push('pictogramme collé au texte: écart ' + (top - bi.bottom).toFixed(1));
      });
      return out;
    });
    await p.screenshot({ path: `${OUT}/roue-${name}.png` });
    assert.deepStrictEqual(bad, [], name + ' ' + bad.join(';'));
    console.log('ok', name);
    await p.close();
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
