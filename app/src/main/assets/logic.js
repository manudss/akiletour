/* Akiletour? : logique pure (équité, rotation, historique). Aucune dépendance, testable sous Node. */
(function (root) {
  'use strict';

  /* Générateur pseudo-aléatoire à graine (mulberry32), pour des tests reproductibles. */
  function rngFrom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randInt(rng, n) { return Math.floor(rng() * n); }
  function shuffle(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = randInt(rng, i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* Parts de la roue. N personnes, M tâches.
     N >= M : N parts = M tâches + (N-M) repos intercalés (jamais côte à côte si repos <= tâches, cercle compris).
     N < M  : M parts (une par tâche), pas de repos. */
  function buildSlots(nPeople, nTasks) {
    var slots = [], g, k;
    if (nTasks < 1 || nPeople < 1) return slots;
    if (nPeople < nTasks) {
      for (k = 0; k < nTasks; k++) slots.push({ type: 'task', task: k });
      return slots;
    }
    var rests = nPeople - nTasks;
    for (g = 0; g < nTasks; g++) {
      slots.push({ type: 'task', task: g });
      var r = Math.floor((g + 1) * rests / nTasks) - Math.floor(g * rests / nTasks);
      for (k = 0; k < r; k++) slots.push({ type: 'rest' });
    }
    return slots;
  }

  /* Qui fait quoi pour un ordre de personnes et un décalage donnés.
     Retour : { slots, byPerson: { id: [slot,...] }, slotPerson: [id par part] } */
  function assign(order, slots, shift) {
    var n = order.length, byPerson = {}, slotPerson = [], i;
    for (i = 0; i < n; i++) byPerson[order[i]] = [];
    if (n >= slots.length) {
      for (i = 0; i < n; i++) {
        var si = ((i - shift) % n + n) % n;     // la personne i prend la part i - shift : tout avance d'un cran
        byPerson[order[i]].push(slots[si]);
        slotPerson[si] = order[i];
      }
    } else {
      for (i = 0; i < slots.length; i++) {
        var p = order[((i + shift) % n + n) % n];
        byPerson[p].push(slots[i]);
        slotPerson[i] = p;
      }
    }
    return { slots: slots, byPerson: byPerson, slotPerson: slotPerson };
  }

  /* Plan d'une roue : ordre courant, décalage de départ, position dans le cycle. */
  function newPlan(peopleIds, mode, rng) {
    var n = peopleIds.length;
    return {
      order: mode === 'hasard' ? shuffle(peopleIds, rng) : peopleIds.slice(),
      start: randInt(rng, Math.max(1, n)),   // le point de départ est tiré au hasard
      turn: 0,                                // tours déjà faits dans ce cycle
      cycle: 0
    };
  }

  function currentShift(plan) { return plan.start + plan.turn; }

  /* Fait avancer le plan d'un tour. Nouveau cycle après N tours : en mode hasard, nouvel ordre tiré au sort
     en évitant de redonner à quelqu'un la même part qu'au tour précédent (quand c'est possible). */
  function advance(plan, peopleIds, slots, mode, rng) {
    var n = peopleIds.length;
    var next = { order: plan.order.slice(), start: plan.start, turn: plan.turn + 1, cycle: plan.cycle };
    if (next.turn >= n) {
      next.turn = 0; next.cycle = plan.cycle + 1;
      if (mode === 'hasard') {
        var last = assign(plan.order, slots, currentShift(plan)).byPerson;
        var best = null;
        for (var tries = 0; tries < 200; tries++) {
          var order = shuffle(peopleIds, rng), start = randInt(rng, n);
          var first = assign(order, slots, start).byPerson, same = 0;
          peopleIds.forEach(function (id) { if (sameSlots(first[id], last[id])) same++; });
          if (best === null || same < best.same) best = { order: order, start: start, same: same };
          if (same === 0) break;
        }
        next.order = best.order; next.start = best.start;
      } else {
        next.start = plan.start + plan.turn + 1;   // l'ordre fixe continue sans à-coup
        next.start = ((next.start % n) + n) % n;
      }
    }
    return next;
  }
  function sameSlots(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i].type !== b[i].type || a[i].task !== b[i].task) return false;
    return true;
  }

  /* Absence : la tâche manquée devient une dette. Au tour suivant la personne la reprend en priorité
     en échangeant avec celui qui l'aurait eue. Retourne les attributions finales (byPerson) et les dettes restantes. */
  function applyOwed(byPerson, owed, slots) {
    var out = {}, debts = {}, id;
    for (id in byPerson) out[id] = byPerson[id].slice();
    for (id in owed) {
      if (!out[id]) { debts[id] = owed[id]; continue; }   // la personne a quitté la roue
      var t = owed[id];
      var holder = null;
      for (var other in out) {
        if (other !== id && out[other].some(function (s) { return s.type === 'task' && s.task === t; })) { holder = other; break; }
      }
      if (holder === null) continue;                        // elle a déjà cette tâche
      var mine = out[id], theirs = out[holder];
      var ti = theirs.findIndex(function (s) { return s.type === 'task' && s.task === t; });
      var taken = theirs.splice(ti, 1)[0];
      // la personne donne en échange une de ses parts (si elle n'en a qu'une, c'est son repos ou sa tâche)
      var given = mine.splice(0, 1)[0];
      mine.push(taken); theirs.push(given);
    }
    return { byPerson: out, debts: debts };
  }

  /* Résumé de ce qui a été fait : par personne, nombre de fois par tâche et de repos. */
  function stats(history, people, tasks) {
    var res = {};
    people.forEach(function (p) {
      res[p.id] = { rests: 0, absent: 0, tasks: tasks.map(function () { return 0; }) };
    });
    history.forEach(function (h) {
      Object.keys(h.assign).forEach(function (pid) {
        if (!res[pid]) return;
        var absent = h.absent && h.absent.indexOf(pid) >= 0;
        h.assign[pid].forEach(function (s) {
          if (absent) { res[pid].absent++; return; }
          if (s.type === 'rest') res[pid].rests++;
          else res[pid].tasks[s.task]++;
        });
      });
    });
    return res;
  }

  var api = {
    rngFrom: rngFrom, shuffle: shuffle, randInt: randInt, buildSlots: buildSlots, assign: assign,
    newPlan: newPlan, advance: advance, currentShift: currentShift, applyOwed: applyOwed, stats: stats
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AkLogic = api;
})(typeof window !== 'undefined' ? window : this);
