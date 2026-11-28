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
