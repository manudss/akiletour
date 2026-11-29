const test = require('node:test');
const assert = require('node:assert');
const L = require('../app/src/main/assets/logic.js');

function ids(n) { return Array.from({ length: n }, (_, i) => 'p' + i); }
function key(s) { return s.type === 'rest' ? 'R' : 'T' + s.task; }

test('parts : N personnes, M tâches, repos intercalés', () => {
  const s = L.buildSlots(5, 3).map(key);
  assert.deepStrictEqual(s, ['T0', 'T1', 'R', 'T2', 'R']);
  assert.strictEqual(L.buildSlots(4, 4).length, 4);
  assert.strictEqual(L.buildSlots(2, 3).length, 3);
});

test('jamais deux repos côte à côte (cercle compris) quand repos <= tâches', () => {
  for (let m = 1; m <= 12; m++) for (let n = m; n <= 12; n++) {
    const rests = n - m; if (rests > m) continue;
    const s = L.buildSlots(n, m);
    assert.strictEqual(s.length, n);
    for (let i = 0; i < n; i++) {
      assert.ok(!(s[i].type === 'rest' && s[(i + 1) % n].type === 'rest'), `N=${n} M=${m} slot ${i}`);
    }
    assert.strictEqual(s.filter(x => x.type === 'rest').length, rests);
  }
});

test('plus de repos que de tâches : tous les repos sont placés, le nombre de parts égale N', () => {
  const s = L.buildSlots(7, 2);
  assert.strictEqual(s.length, 7);
  assert.strictEqual(s.filter(x => x.type === 'rest').length, 5);
});

function playCycles(n, m, mode, cycles, seed) {
  const rng = L.rngFrom(seed), people = ids(n), slots = L.buildSlots(n, m);
  let plan = L.newPlan(people, mode, rng);
  const turns = [];
  for (let t = 0; t < n * cycles; t++) {
    turns.push({ cycle: plan.cycle, byPerson: L.assign(plan.order, slots, L.currentShift(plan)).byPerson });
    plan = L.advance(plan, people, slots, mode, rng);
  }
  return { turns, people, slots };
}

test('équité par cycle : chacun fait chaque tâche une fois et les repos sont partagés', () => {
  for (const mode of ['ordre', 'hasard']) {
    for (let m = 1; m <= 8; m++) for (let n = m; n <= 9; n++) {
      const { turns, people } = playCycles(n, m, mode, 3, 100 + n * 10 + m);
      for (let c = 0; c < 3; c++) {
        const cyc = turns.filter(t => t.cycle === c);
        assert.strictEqual(cyc.length, n);
        for (const p of people) {
          const seen = cyc.flatMap(t => t.byPerson[p].map(key));
          for (let k = 0; k < m; k++) assert.strictEqual(seen.filter(x => x === 'T' + k).length, 1, `${mode} N=${n} M=${m} ${p} tâche ${k}`);
          assert.strictEqual(seen.filter(x => x === 'R').length, n - m);
        }
      }
    }
  }
});

test('à chaque tour, chaque tâche a exactement une personne', () => {
  for (const mode of ['ordre', 'hasard']) {
    const { turns, slots } = playCycles(5, 3, mode, 4, 7);
    for (const t of turns) {
      const all = Object.values(t.byPerson).flat().map(key);
      for (let k = 0; k < 3; k++) assert.strictEqual(all.filter(x => x === 'T' + k).length, 1);
      assert.strictEqual(all.length, slots.length);
    }
  }
});

test('moins de personnes que de tâches : tout le monde fait tout sur un cycle', () => {
  const { turns, people } = playCycles(2, 3, 'ordre', 2, 3);
  for (const p of people) {
    const seen = turns.filter(t => t.cycle === 0).flatMap(t => t.byPerson[p].map(key));
    ['T0', 'T1', 'T2'].forEach(k => assert.strictEqual(seen.filter(x => x === k).length, 1));
  }
});

test('mode ordre : personne n\'est au repos deux tours de suite (5 personnes, 3 tâches)', () => {
  const { turns, people } = playCycles(5, 3, 'ordre', 4, 11);
  for (const p of people) {
    for (let t = 1; t < turns.length; t++) {
      const a = turns[t - 1].byPerson[p][0], b = turns[t].byPerson[p][0];
      assert.ok(!(a.type === 'rest' && b.type === 'rest'), `${p} tours ${t - 1}-${t}`);
    }
  }
});

test('mode ordre : mêmes ordres de passage cycle après cycle', () => {
  const { turns } = playCycles(4, 4, 'ordre', 2, 5);
  for (let t = 0; t < 4; t++) assert.deepStrictEqual(
    JSON.stringify(turns[t].byPerson), JSON.stringify(turns[t + 4].byPerson));
});

test('mode hasard : l\'ordre change entre cycles pour au moins une graine, et reste reproductible', () => {
  const a = playCycles(6, 6, 'hasard', 3, 21), b = playCycles(6, 6, 'hasard', 3, 21);
  assert.deepStrictEqual(JSON.stringify(a.turns), JSON.stringify(b.turns));
  let different = false;
  for (let s = 1; s < 10 && !different; s++) {
    const r = playCycles(6, 6, 'hasard', 2, s);
    if (JSON.stringify(r.turns[0].byPerson) !== JSON.stringify(r.turns[6].byPerson)) different = true;
  }
  assert.ok(different);
});

test('mode hasard : même part deux tours de suite évitée à la frontière de cycle quand c\'est possible', () => {
  let bad = 0, total = 0;
  for (let s = 1; s <= 40; s++) {
    const { turns, people } = playCycles(5, 5, 'hasard', 3, s);
    for (const t of [5, 10]) for (const p of people) { total++; if (key(turns[t - 1].byPerson[p][0]) === key(turns[t].byPerson[p][0])) bad++; }
  }
  assert.strictEqual(bad, 0, `${bad}/${total}`);
});

test('le départ est tiré au hasard : plusieurs points de départ possibles', () => {
  const starts = new Set();
  for (let s = 1; s <= 30; s++) starts.add(L.newPlan(ids(5), 'ordre', L.rngFrom(s)).start);
  assert.ok(starts.size > 1);
});

test('absence : sans la personne absente, tout le monde présent a une part et chaque tâche une personne', () => {
  const people = ids(5), tasks = 3;
  for (let seed = 1; seed <= 20; seed++) {
    const rng = L.rngFrom(seed), plan = L.newPlan(people, 'ordre', rng);
    for (let mask = 1; mask < 31; mask++) {
      const present = people.filter((_, i) => !(mask & (1 << i)));
      const order = plan.order.filter(x => present.includes(x));
      if (!order.length) continue;
      const slots = L.buildSlots(order.length, tasks);
      const by = L.assign(order, slots, L.currentShift(plan)).byPerson;
      assert.deepStrictEqual(Object.keys(by).sort(), order.slice().sort());
      const all = Object.values(by).flat().map(key);
      assert.strictEqual(all.length, slots.length);
      for (let k = 0; k < tasks; k++) assert.strictEqual(all.filter(x => x === 'T' + k).length, 1);
    }
  }
});

test('moins de personnes que de tâches : les tâches d\'une même personne se suivent sur la roue', () => {
  const slots = L.buildSlots(3, 5), order = ids(3);
  for (let shift = 0; shift < 3; shift++) {
    const sp = L.assign(order, slots, shift).slotPerson;
    let changes = 0; for (let i = 1; i < sp.length; i++) if (sp[i] !== sp[i - 1]) changes++;
    assert.strictEqual(changes, 2);
  }
});

test('statistiques : comptage des tâches, repos et absences', () => {
  const people = ids(3).map(id => ({ id })), tasks = [{}, {}];
  const slots = L.buildSlots(3, 2);
  const h = [
    { assign: { p0: [slots[0]], p1: [slots[1]], p2: [slots[2]] }, absent: [] },
    { assign: { p0: [slots[2]], p1: [], p2: [slots[1]] }, absent: ['p1'] }
  ];
  const s = L.stats(h, people, tasks);
  assert.deepStrictEqual(s.p0.tasks, [1, 0]); assert.strictEqual(s.p0.rests, 1);
  assert.strictEqual(s.p1.absent, 1); assert.deepStrictEqual(s.p1.tasks, [0, 1]);
});

/* Simulation : un tour avec absents, historique réel, comme dans l'appli. */
function simulate(n, m, turns, seed, absentFn, opts) {
  opts = opts || {};
  const rng = L.rngFrom(seed), people = ids(n), history = [];
  let plan = L.newPlan(people, 'ordre', rng); const slots0 = L.buildSlots(n, m);
  for (let t = 0; t < turns; t++) {
    const absent = absentFn(t, people), present = people.filter(p => !absent.includes(p));
    if (!present.length) { plan = L.advance(plan, people, slots0, 'ordre', rng); continue; }
    const slots = L.buildSlots(present.length, m);
    const sh = L.bestShift(present, slots, L.currentShift(plan), history, m, absent);
    const by = L.assign(present, slots, sh).byPerson, assign = {};
    people.forEach(p => assign[p] = (by[p] || []).map(s => ({ type: s.type, task: s.task })));
    history.push({ assign, absent });
    plan = L.advance(plan, people, slots0, 'ordre', rng);
  }
  return { history, people };
}

test('absence : à chaque tour, chaque tâche a exactement une personne présente', () => {
  const r = simulate(5, 4, 40, 3, (t, p) => t % 3 === 0 ? [p[t % 5]] : []);
  r.history.forEach(h => {
    const c = [0, 0, 0, 0];
    Object.keys(h.assign).forEach(id => h.assign[id].forEach(s => { if (s.type === 'task') c[s.task]++; }));
    assert.deepStrictEqual(c, [1, 1, 1, 1]);
    h.absent.forEach(a => assert.strictEqual(h.assign[a].length, 0));
  });
});

test('absence récurrente : l\'écart par tâche reste borné pour les présents, mieux que sans compensation', () => {
  const abs = (t, p) => (t % 4 !== 3 ? [p[0]] : []);   // p0 souvent absent
  const r = simulate(4, 4, 80, 5, abs);
  const bal = L.balance(r.history, r.people, 4);
  r.people.forEach(id => bal[id].forEach(v => assert.ok(Math.abs(v) <= 3, id + ' ' + v)));
});

test('retour d\'une absence : aucun rattrapage automatique (pas de tâche en plus par rapport aux présents)', () => {
  const r = simulate(4, 4, 24, 7, (t, p) => t < 12 ? [p[0]] : []);
  const bal = L.balance(r.history, r.people, 4);
  // p0 n'a ni fait ni "attendu" pendant son absence : son solde reste proche de 0
  bal.p0.forEach(v => assert.ok(Math.abs(v) <= 1.5, 'p0 ' + v));
  // premier tour de retour : p0 reçoit exactement une tâche, comme chacun
  const back = r.history[12].assign;
  assert.strictEqual(back.p0.filter(s => s.type === 'task').length, 1);
});

test('nouveau participant : zéro historique, aucune dette, pas de rattrapage', () => {
  const hist = [];
  for (let t = 0; t < 6; t++) { const a = {}; ['a', 'b', 'c'].forEach((id, i) => a[id] = [{ type: 'task', task: (i + t) % 3 }]); hist.push({ assign: a, absent: [] }); }
  const bal = L.balance(hist, ['a', 'b', 'c', 'nouveau'], 3);
  assert.deepStrictEqual(bal.nouveau, [0, 0, 0]);
  bal.a.forEach(v => assert.ok(Math.abs(v) < 1e-9));
});

test('historique modifié (tour supprimé) : le calcul suit l\'historique restant', () => {
  const r = simulate(4, 4, 10, 9, () => []);
  const full = L.balance(r.history, r.people, 4), cut = L.balance(r.history.slice(0, 5), r.people, 4);
  assert.notDeepStrictEqual(full, cut);
  const cut2 = L.balance(r.history.slice(0, 5), r.people, 4);
  assert.deepStrictEqual(cut, cut2);
});

test('sans absent, le cycle prévu n\'est pas modifié (mode ordre fidèle)', () => {
  const r = simulate(5, 3, 10, 11, () => []);
  const rng = L.rngFrom(11), people = ids(5), slots = L.buildSlots(5, 3); let plan = L.newPlan(people, 'ordre', rng);
  r.history.forEach(h => {
    const by = L.assign(plan.order, slots, L.currentShift(plan)).byPerson;
    people.forEach(p => assert.deepStrictEqual(h.assign[p], by[p].map(s => ({ type: s.type, task: s.task }))));
    plan = L.advance(plan, people, slots, 'ordre', rng);
  });
});

/* Export / import */
function sample() {
  return { v: 1, known: ['Zélie'], tours: [
    { id: 'a', name: 'Douches', people: [{ id: 'p1', name: 'Zélie' }, { id: 'p2', name: 'Marcel' }], tasks: [{ name: 'T' }], opened: { 0: { names: { p1: 'Zélie', p2: 'Marcel' }, assign: { p1: [], p2: [] } } }, plan: { order: ['p1', 'p2'] }, history: [{ names: { p1: 'Zélie', p2: 'Marcel' }, assign: { p1: [], p2: [] } }] },
    { id: 'b', name: 'Avent', people: [{ id: 'p3', name: 'Ugo' }], tasks: [], opened: {}, plan: null, history: [] }] };
}
test('export : cartes choisies seulement, jamais la liste des prénoms', () => {
  const e = L.buildExport(sample(), [1], {});
  assert.strictEqual(e.tours.length, 1); assert.strictEqual(e.tours[0].id, 'b'); assert.ok(!('known' in e));
  assert.ok(!JSON.stringify(e).includes('Zélie'));
});
test('export anonymisé complet et modèle : aucun prénom ne fuit', () => {
  [{ anon: true }, { anon: true, model: true }].forEach(o => {
    const j = JSON.stringify(L.buildExport(sample(), [0, 1], o));
    ['Zélie', 'Marcel', 'Ugo'].forEach(n => assert.ok(!j.includes(n), n + ' ' + JSON.stringify(o)));
    assert.ok(j.includes('Personne 1') && j.includes('Personne 2'));
  });
  const m = L.buildExport(sample(), [0], { model: true }).tours[0];
  assert.deepStrictEqual([m.history, m.opened, m.plan], [[], {}, null]);
});
test('export ne modifie pas l\'original', () => {
  const s = sample(); L.buildExport(s, [0], { anon: true, model: true });
  assert.strictEqual(s.tours[0].people[0].name, 'Zélie'); assert.strictEqual(s.tours[0].history.length, 1);
});
test('import : ancien format accepté, invalide refusé', () => {
  assert.strictEqual(L.parseImport('pas du json'), null);
  assert.strictEqual(L.parseImport('{"v":2,"tours":[]}'), null);
  const old = L.parseImport(JSON.stringify({ v: 1, tours: [{ name: 'Ancien', people: [], tasks: [] }, 'x'] }));
  assert.strictEqual(old.tours.length, 1); assert.deepStrictEqual(old.tours[0].history, []); assert.ok(old.tours[0].id);
});
test('import : ajoute sans effacer, identifiants et noms en collision réglés, sans prénoms ajoutés à la liste', () => {
  const st = sample(); let n = 0;
  const d = L.parseImport(JSON.stringify(sample()));
  const added = L.mergeImport(st, d.tours, () => 'nid' + (n++));
  assert.strictEqual(st.tours.length, 4); assert.strictEqual(added.length, 2);
  assert.strictEqual(new Set(st.tours.map(t => t.id)).size, 4);
  assert.deepStrictEqual(st.tours.map(t => t.name), ['Douches', 'Avent', 'Douches (2)', 'Avent (2)']);
  assert.strictEqual(st.tours[0].history.length, 1);
  assert.deepStrictEqual(st.known, ['Zélie']);
});

test('paliers : avancement, équilibre, présence (aucun palier sans les tours qui le justifient)', () => {
  const ids = ['a', 'b', 'c'];
  const mk = (n, abs) => ({ n, absent: abs || [], names: {}, ts: 0, assign: { a: [{ type: 'task', task: n % 3 }], b: [{ type: 'task', task: (n + 1) % 3 }], c: [{ type: 'task', task: (n + 2) % 3 }] } });
  let b = L.badges([], ids, 3, 30); assert.ok(b.collective.every(x => !x.ok) && b.persons.every(x => x.who.length === 0), 'rien de débloqué à vide');
  const h = Array.from({ length: 5 }, (_, i) => mk(i));
  b = L.badges(h, ids, 3, 30); const ok = id => b.collective.find(x => x.id === id).ok;
  assert.ok(ok('first') && ok('five') && !ok('ten') && !ok('half') && ok('fair') && ok('together'));
  assert.deepStrictEqual(b.persons.find(x => x.id === 'loyal').who.sort(), ['a', 'b', 'c']);
  assert.deepStrictEqual(b.persons.find(x => x.id === 'allround').who.length, 3, 'chacun a fait chaque option sur 5 tours de rotation');
  const withAbs = h.slice(); withAbs[2] = mk(2, ['a']);
  b = L.badges(withAbs, ids, 3, 30); assert.ok(!b.collective.find(x => x.id === 'together').ok, 'une absence au milieu de 5 tours coupe la série : pas de « Tous présents »');
  const long = Array.from({ length: 14 }, (_, i) => mk(i, i === 4 ? ['a'] : []));
  b = L.badges(long, ids, 3, 30); const tg = b.collective.find(x => x.id === 'together');
  assert.ok(tg.ok && tg.cur === 5, '5 tours de suite sans absent après l\'absence (tours 6 à 14) : débloqué');
  const short = Array.from({ length: 9 }, (_, i) => mk(i, i === 4 ? ['a'] : []));
  b = L.badges(short, ids, 3, 30); assert.ok(!b.collective.find(x => x.id === 'together').ok && b.collective.find(x => x.id === 'together').cur === 4, 'série la plus longue = 4 : compteur 4/5');
  assert.strictEqual(L.streak(withAbs, 'a'), 2, 'série de présence coupée par l\'absence');
  assert.ok(L.badges(Array.from({ length: 30 }, (_, i) => mk(i)), ids, 3, 30).collective.find(x => x.id === 'full').ok);
});

test('calendrier par dates : indices, jours ajoutés, grille du mois', () => {
  const L = require('../app/src/main/assets/logic.js');
  assert.strictEqual(L.dayIndex('2026-03-28', '2026-03-30'), 2); // passage à l'heure d'été
  assert.strictEqual(L.dayIndex('2026-10-24', '2026-10-26'), 2); // retour à l'heure d'hiver
  assert.strictEqual(L.dayIndex('2026-12-30', '2027-01-02'), 3);
  assert.strictEqual(L.addDays('2026-02-27', 2), '2026-03-01');
  assert.strictEqual(L.addDays('2028-02-28', 1), '2028-02-29');
  const g = L.monthGrid(2026, 10); // novembre 2026 : le 1er est un dimanche
  assert.strictEqual(g.filter(Boolean).length, 30);
  assert.strictEqual(g.indexOf('2026-11-01'), 6);
  assert.strictEqual(L.monthGrid(2026, 5)[0], '2026-06-01'); // 1er juin 2026 : lundi
});
