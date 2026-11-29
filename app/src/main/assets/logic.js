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
        // blocs contigus : les tâches d'une même personne se suivent sur la roue (un seul nom sur l'anneau)
        var p = order[((Math.floor(i * n / slots.length) + shift) % n + n) % n];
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

  /* Résumé de ce qui a été fait : par personne, nombre de fois par tâche et de repos. */
  function stats(history, people, tasks) {
    var res = {};
    people.forEach(function (p) {
      res[p.id] = { rests: 0, absent: 0, tasks: tasks.map(function () { return 0; }) };
    });
    history.forEach(function (h) {
      (h.absent || []).forEach(function (pid) { if (res[pid]) res[pid].absent++; });
      Object.keys(h.assign).forEach(function (pid) {
        if (!res[pid] || (h.absent && h.absent.indexOf(pid) >= 0)) return;
        h.assign[pid].forEach(function (s) {
          if (s.type === 'rest') res[pid].rests++;
          else if (res[pid].tasks[s.task] !== undefined) res[pid].tasks[s.task]++;
        });
      });
    });
    return res;
  }


  /* Équilibre par personne et par tâche, conditionné à la présence réelle.
     Pour chaque tour validé où la personne était présente (dans la roue, non absente), on lui "attribue" la part
     attendue 1/(nombre de présents) de chaque tâche. Solde = fait - attendu. Une personne absente ou pas encore
     arrivée n'accumule ni attendu ni fait : revenir d'une absence ne donne aucun rattrapage automatique. */
  function balance(history, people, nTasks) {
    var bal = {};
    people.forEach(function (id) { bal[id] = []; for (var k = 0; k < nTasks; k++) bal[id].push(0); });
    history.forEach(function (h) {
      var ids = Object.keys(h.assign || {}), abs = h.absent || [];
      var present = ids.filter(function (id) { return abs.indexOf(id) < 0; });
      if (!present.length) return;
      present.forEach(function (id) {
        if (!bal[id]) return;
        for (var k = 0; k < nTasks; k++) bal[id][k] -= 1 / present.length;
        (h.assign[id] || []).forEach(function (sl) { if (sl.type === 'task' && sl.task < nTasks) bal[id][sl.task] += 1; });
      });
    });
    return bal;
  }


  /* Plus longue série de tours consécutifs où la personne était présente (dans la roue, non absente). */
  function streak(history, id) {
    var best = 0, cur = 0;
    history.forEach(function (h) {
      var here = h.assign && h.assign[id] && (h.absent || []).indexOf(id) < 0;
      if (here) { cur++; if (cur > best) best = cur; } else cur = 0;
    });
    return best;
  }

  /* Paliers à débloquer. Rien de punitif : on récompense l'avancée, la présence et l'équilibre.
     Collectifs : ok, cur / goal. Par personne : who (liste d'identifiants). */
  function badges(history, ids, nTasks, cases) {
    var n = history.length, st = stats(history, ids.map(function (id) { return { id: id }; }), new Array(nTasks).fill(0));
    var bal = balance(history, ids, nTasks), maxGap = 0;
    ids.forEach(function (id) { bal[id].forEach(function (v) { if (Math.abs(v) > maxGap) maxGap = Math.abs(v); }); });
    var runBest = 0, run = 0;
    history.forEach(function (h) { if ((h.absent || []).length) run = 0; else { run++; if (run > runBest) runBest = run; } });
    var all = [
      { id: 'first', label: 'Premier tour', desc: 'Valider un premier tour', ok: n >= 1, cur: Math.min(n, 1), goal: 1 },
      { id: 'five', label: 'Cinq tours', desc: 'Valider 5 tours', ok: n >= 5, cur: Math.min(n, 5), goal: 5 },
      { id: 'ten', label: 'Dix tours', desc: 'Valider 10 tours', ok: n >= 10, cur: Math.min(n, 10), goal: 10 },
      { id: 'half', label: 'Mi-parcours', desc: 'Valider la moitié des cases', ok: cases > 0 && n >= Math.ceil(cases / 2), cur: Math.min(n, Math.ceil(cases / 2)), goal: Math.ceil(cases / 2) },
      { id: 'full', label: 'Roue terminée', desc: 'Valider toutes les cases', ok: cases > 0 && n >= cases, cur: Math.min(n, cases), goal: cases },
      { id: 'fair', label: 'Équipe équilibrée', desc: 'Au moins 3 tours et personne à plus d\'1 part d\'écart avec sa part attendue', ok: n >= 3 && maxGap <= 1 + 1e-9, cur: 0, goal: 0 },
      { id: 'together', label: 'Tous présents', desc: 'Valider 5 tours de suite sans aucun absent', ok: runBest >= 5, cur: Math.min(runBest, 5), goal: 5 }
    ];
    var persons = [
      { id: 'allround', label: 'Touche-à-tout', desc: 'A fait chaque option au moins une fois', who: nTasks >= 2 ? ids.filter(function (id) { return st[id].tasks.every(function (x) { return x > 0; }); }) : [] },
      { id: 'loyal', label: 'Fidèle au poste', desc: 'Présent à 5 tours de suite', who: ids.filter(function (id) { return streak(history, id) >= 5; }) }
    ];
    return { collective: all, persons: persons };
  }

  /* Choix du décalage pour un tour avec absents : on garde l'ordre des présents (mode ordre ou hasard inchangé)
     et on ne choisit que parmi ses rotations. Coût d'une rotation = somme des soldes (personne, tâche) attribués :
     on donne chaque tâche à ceux qui l'ont le moins faite par rapport à leurs occasions réelles.
     Égalité : la rotation la plus proche du décalage prévu par le cycle. */
  function bestShift(present, slots, plannedShift, history, nTasks, absentNow) {
    var n = present.length;
    if (n < 2) return plannedShift;
    // sans aucune absence passée ni présente, le cycle prévu s'applique tel quel
    if (!(absentNow && absentNow.length) && !history.some(function (h) { return h.absent && h.absent.length; })) return plannedShift;
    var bal = balance(history, present, nTasks), best = null, planned = ((plannedShift % n) + n) % n;
    for (var s = 0; s < n; s++) {
      var by = assign(present, slots, s).byPerson, cost = 0;
      present.forEach(function (id) { by[id].forEach(function (sl) { if (sl.type === 'task') cost += bal[id][sl.task]; }); });
      var dist = Math.min((s - planned + n) % n, (planned - s + n) % n);
      if (best === null || cost < best.cost - 1e-9 || (Math.abs(cost - best.cost) <= 1e-9 && dist < best.dist)) best = { s: s, cost: cost, dist: dist };
    }
    return best.s;
  }

  /* ---- Export / import ---- */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function replaceNames(node, map) {
    if (Array.isArray(node)) { node.forEach(function (x) { replaceNames(x, map); }); return; }
    if (!node || typeof node !== 'object') return;
    Object.keys(node).forEach(function (k) {
      if (k === 'names' && node[k] && typeof node[k] === 'object' && !Array.isArray(node[k])) {
        Object.keys(node[k]).forEach(function (id) { if (map[id]) node[k][id] = map[id]; });
      } else replaceNames(node[k], map);
    });
  }
  /* Texte exporté : seulement les tours choisis (indices), jamais la liste des prénoms déjà saisis.
     model : sans historique ni résultats (cases refermées). anon : prénoms remplacés par "Personne 1", "Personne 2"... */
  function buildExport(state, indexes, opts) {
    opts = opts || {};
    var tours = indexes.map(function (i) { return clone(state.tours[i]); }).filter(Boolean);
    tours.forEach(function (t) {
      var map = {};
      if (opts.anon) t.people.forEach(function (p, i) { map[p.id] = 'Personne ' + (i + 1); });
      if (opts.model) { t.opened = {}; t.plan = null; t.history = []; delete t.stats; if (t.cal) t.cal.start = null; }
      else if (opts.anon) replaceNames(t, map);
      if (opts.anon) t.people.forEach(function (p) { p.name = map[p.id]; });
    });
    return { v: 1, app: 'akiletour', model: !!opts.model, anon: !!opts.anon, tours: tours };
  }
  /* Lecture d'une sauvegarde, anciens formats compris (v1 sans "app", tours complets). Renvoie la liste ou null. */
  function parseImport(text) {
    var d;
    try { d = JSON.parse(text); } catch (e) { return null; }
    if (!d || d.v !== 1 || !Array.isArray(d.tours)) return null;
    var ok = d.tours.filter(function (t) { return t && typeof t === 'object' && Array.isArray(t.people) && Array.isArray(t.tasks); });
    ok.forEach(function (t) {
      if (!t.opened || typeof t.opened !== 'object') t.opened = {};
      if (!Array.isArray(t.history)) t.history = [];
      if (!t.name) t.name = 'Roue importée';
      if (!t.id) t.id = 'x' + Math.random().toString(36).slice(2, 9);
    });
    return { tours: ok, model: !!d.model, anon: !!d.anon };
  }
  /* Ajoute les tours choisis sans toucher à l'existant. Identifiant déjà pris : nouvel identifiant.
     Nom déjà pris : " (2)", " (3)"... Renvoie les tours ajoutés. */
  function mergeImport(state, tours, newId) {
    var ids = state.tours.map(function (t) { return t.id; }), names = state.tours.map(function (t) { return t.name; }), added = [];
    tours.forEach(function (src) {
      var t = clone(src);
      while (ids.indexOf(t.id) >= 0) t.id = newId();
      var base = t.name, n = 2;
      while (names.indexOf(t.name) >= 0) t.name = base + ' (' + (n++) + ')';
      ids.push(t.id); names.push(t.name); state.tours.push(t); added.push(t);
    });
    return added;
  }

  /* Calendrier par dates. Les jours sont comptés en UTC à midi pour ignorer l'heure d'été. */
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function dayNum(str) { var a = str.split('-'); return Math.floor(Date.UTC(+a[0], +a[1] - 1, +a[2], 12) / 86400000); }
  function dayIndex(start, day) { return dayNum(day) - dayNum(start); }
  function addDays(str, n) { var d = new Date((dayNum(str) + n) * 86400000 + 43200000); return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
  /* Grille d'un mois : lundi en premier, null pour les trous. Renvoie les dates 'AAAA-MM-JJ'. */
  function monthGrid(year, month) {
    var first = new Date(Date.UTC(year, month, 1, 12)), lead = (first.getUTCDay() + 6) % 7, n = new Date(Date.UTC(year, month + 1, 0, 12)).getUTCDate(), out = [], i;
    for (i = 0; i < lead; i++) out.push(null);
    for (i = 1; i <= n; i++) out.push(year + '-' + ('0' + (month + 1)).slice(-2) + '-' + ('0' + i).slice(-2));
    return out;
  }

  var api = {
    ymd: ymd, dayIndex: dayIndex, addDays: addDays, monthGrid: monthGrid,
    rngFrom: rngFrom, shuffle: shuffle, randInt: randInt, buildSlots: buildSlots, assign: assign,
    newPlan: newPlan, advance: advance, currentShift: currentShift, stats: stats, buildExport: buildExport, parseImport: parseImport, mergeImport: mergeImport, balance: balance, bestShift: bestShift, badges: badges, streak: streak
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AkLogic = api;
})(typeof window !== 'undefined' ? window : this);
