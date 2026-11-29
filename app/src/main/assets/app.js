(function () {
  'use strict';
  var L = window.AkLogic, ICONS = window.AK_ICONS, KEY = 'akiletour.v1';
  var THEMES = [
    ['Avent', '#b71c1c', '#ffd54f', 'Calendrier'], ['Neige', '#42a5f5', '#e3f2fd', 'Étoile'],
    ['Cuisine', '#fb8c00', '#fff3e0', 'Cuisine'], ['Maison propre', '#00acc1', '#e0f7fa', 'Balai'],
    ['Jeux et écrans', '#7e57c2', '#ede7f6', 'Manette'], ['Jardin', '#43a047', '#e8f5e9', 'Plante'],
    ['Fête', '#ec407a', '#fce4ec', 'Gâteau'], ['Océan', '#0277bd', '#e1f5fe', 'Piscine'],
    ['Soirée et nuit', '#283593', '#c5cae9', 'Nuit'], ['Forain', '#f9a825', '#fff9c4', 'Roue'],
    ['Famille', '#ef6c6c', '#ffebee', 'Groupe'], ['Sport', '#00897b', '#e0f2f1', 'Sport'],
    ['École', '#6d4c41', '#efebe9', 'Cartable'], ['Voyage', '#ab47bc', '#f3e5f5', 'Voiture']];
  var PAL = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#d81b60', '#6d4c41', '#00897b', '#7cb342', '#5c6bc0'];
  /* Une palette de couleurs vives pour les tâches par thème (même ordre que THEMES). */
  var TPAL = [
    ['#b71c1c', '#1b5e20', '#f9a825', '#8d6e63', '#ad1457', '#00695c', '#e65100', '#4e342e', '#2e7d32', '#c62828', '#ff8f00', '#6a1b9a'],
    ['#1565c0', '#0288d1', '#26a69a', '#5c6bc0', '#00838f', '#7e57c2', '#3949ab', '#4db6ac', '#039be5', '#455a64', '#2962ff', '#00acc1'],
    ['#e64a19', '#f9a825', '#c62828', '#6d4c41', '#ef6c00', '#827717', '#bf360c', '#d84315', '#8d6e63', '#ff8f00', '#a1887f', '#558b2f'],
    ['#00838f', '#26a69a', '#0277bd', '#43a047', '#5e35b1', '#00acc1', '#00897b', '#1e88e5', '#7cb342', '#006064', '#3949ab', '#8e24aa'],
    ['#7e57c2', '#d81b60', '#00bcd4', '#ffb300', '#43a047', '#5c6bc0', '#ec407a', '#26c6da', '#ff7043', '#8e24aa', '#3949ab', '#9ccc65'],
    ['#2e7d32', '#7cb342', '#f9a825', '#e53935', '#8e24aa', '#00897b', '#ef6c00', '#558b2f', '#d81b60', '#6d4c41', '#43a047', '#fbc02d'],
    ['#d81b60', '#8e24aa', '#fb8c00', '#00acc1', '#fdd835', '#5c6bc0', '#e53935', '#43a047', '#ec407a', '#ab47bc', '#ffa000', '#1e88e5'],
    ['#0277bd', '#00838f', '#26a69a', '#1565c0', '#ff7043', '#00acc1', '#0097a7', '#3949ab', '#4db6ac', '#ef6c00', '#039be5', '#5c6bc0'],
    ['#3949ab', '#7e57c2', '#ffb300', '#ad1457', '#00838f', '#5c6bc0', '#6a1b9a', '#f9a825', '#1565c0', '#c2185b', '#4527a0', '#ff8f00'],
    ['#f9a825', '#e53935', '#1e88e5', '#43a047', '#8e24aa', '#fb8c00', '#d81b60', '#00acc1', '#5d4037', '#fdd835', '#3949ab', '#7cb342'],
    ['#ef5350', '#ec407a', '#ff8a65', '#ffa726', '#66bb6a', '#26a69a', '#42a5f5', '#7e57c2', '#8d6e63', '#d4a017', '#5c6bc0', '#26c6da'],
    ['#00897b', '#1e88e5', '#fb8c00', '#e53935', '#7cb342', '#3949ab', '#00acc1', '#f9a825', '#8e24aa', '#43a047', '#d81b60', '#455a64'],
    ['#3949ab', '#e53935', '#fbc02d', '#43a047', '#8e24aa', '#fb8c00', '#00acc1', '#6d4c41', '#d81b60', '#1e88e5', '#7cb342', '#5e35b1'],
    ['#ab47bc', '#00acc1', '#ff7043', '#43a047', '#1e88e5', '#fdd835', '#d81b60', '#00897b', '#5c6bc0', '#ef6c00', '#26a69a', '#c2185b']];
  var PASTEL = ['#ffcdd2', '#ffe0b2', '#fff59d', '#c8e6c9', '#b2ebf2', '#bbdefb', '#d1c4e9', '#f8bbd0', '#d7ccc8', '#b2dfdb', '#dcedc8', '#c5cae9'];
  var REST_COLOR = '#90a4ae';
  var state, view = { name: 'home' }, $app = document.getElementById('app'), $dlg = document.getElementById('dlg');

  /* mélange de deux couleurs #rrggbb : part de la seconde, de 0 à 1 */
  function mix(a, b, k) {
    var f = function (h, i) { return parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16); };
    return '#' + [0, 1, 2].map(function (i) { return ('0' + Math.round(f(a, i) * (1 - k) + f(b, i) * k).toString(16)).slice(-2); }).join('');
  }
  function uid() { return Math.random().toString(36).slice(2, 9); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(name, size, color) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="' + (color || '#fff') + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS['Roue']) + '</svg>';
  }
  function load() {
    /* Double enregistrement : localStorage (WebView) et un fichier privé de l'appli écrit tout de suite par la coque Android.
       La WebView peut garder une écriture en mémoire quelques secondes : si l'appli est arrêtée avant, le fichier a la version la plus récente.
       Au démarrage on prend la copie la plus récente des deux (horodatage dans akiletour.v1.ts). */
    try {
      var raw = localStorage.getItem(KEY), lsTs = Number(localStorage.getItem(KEY + '.ts')) || 0;
      if (window.Android && Android.loadState) {
        var nat = null; try { nat = JSON.parse(Android.loadState() || 'null'); } catch (e) { nat = null; }
        if (nat && typeof nat.state === 'string' && nat.ts > lsTs) { raw = nat.state; try { localStorage.setItem(KEY, raw); localStorage.setItem(KEY + '.ts', String(nat.ts)); } catch (e) { } }
      }
      state = JSON.parse(raw);
    } catch (e) { state = null; }
    if (!state || state.v !== 1 || !Array.isArray(state.tours)) state = { v: 1, tours: [] };
    state.tours.forEach(ensureColors);
    /* Migration des ids : rien n'est écrit au chargement. Les ids sont refaits à l'identique à chaque lancement tant que rien n'est enregistré, puis enregistrés ensemble avec les copies d'options à la première sauvegarde. */
    if (!Array.isArray(state.known)) { state.known = []; state.tours.forEach(mergeKnown); }
  }
  function freeColor(list, used) {
    for (var i = 0; i < list.length; i++) if (used.indexOf(list[i]) < 0) return list[i];
    return list[used.length % list.length];
  }
  /* Chaque personne et chaque tâche garde sa couleur : pastel pour les personnes, vives pour les tâches. */
  /* Identité stable des options : chaque option a un id ; chaque tour garde une copie (topts) de ses options au moment du tirage.
     Les résultats désignent une option par son rang DANS cette copie, jamais dans la liste actuelle. */
  function snapTasks(t) { return t.tasks.map(function (k) { return { id: k.id, name: k.name, icon: k.icon, color: k.color }; }); }
  function ensureIds(t) {
    var seen = {};
    t.tasks.forEach(function (k) { if (!k.id || seen[k.id]) k.id = uid(); seen[k.id] = 1; });
    var done = [];
    function mig(r) {
      if (!r || typeof r !== 'object' || done.indexOf(r) >= 0) return; done.push(r);
      if (!Array.isArray(r.topts)) { r.topts = snapTasks(t); r.topts.forEach(function (o) { o.est = true; });  /* nom repris des options actuelles : non garanti pour un tour d'avant la mise à jour */ if (r.tcolors) r.topts.forEach(function (o, i) { if (r.tcolors[i]) o.color = r.tcolors[i]; }); }
    }
    (t.history || []).forEach(mig); Object.keys(t.opened || {}).forEach(function (k) { mig(t.opened[k]); });
  }
  /* Historique relu avec les rangs actuels des options (par id) : une option retirée n'a plus de colonne, les autres gardent leurs comptes. */
  /* Options des statistiques : les options actuelles, puis les options retirées (dernier nom connu dans les tours), avec removed:true. */
  function statOpts(t) {
    var all = t.tasks.map(function (k) { return { id: k.id, name: k.name, color: k.color || '#888', removed: false }; }), known = {};
    all.forEach(function (o) { known[o.id] = 1; });
    t.history.forEach(function (r) { (r.topts || []).forEach(function (o, i) {
      if (known[o.id]) return;
      var used = (r.slots || []).some(function (sl) { return sl.type === 'task' && sl.task === i; }); if (!used) return;
      known[o.id] = 1; all.push({ id: o.id, name: o.name, color: (r.tcolors && r.tcolors[i]) || o.color || '#888', removed: true });
    }); });
    return all;
  }
  function normHistory(t, withRemoved) {
    var cur = {}; (withRemoved ? statOpts(t) : t.tasks).forEach(function (k, i) { cur[k.id] = i; });
    function mapSl(r, sl) { if (sl.type !== 'task') return sl; var o = r.topts && r.topts[sl.task], i = o ? cur[o.id] : sl.task; return i === undefined ? null : { type: 'task', task: i }; }
    return t.history.map(function (r) {
      var c = {}; for (var k in r) c[k] = r[k];
      c.slots = (r.slots || []).map(function (sl) { return mapSl(r, sl); }).filter(Boolean);
      c.assign = {}; for (var pid in (r.assign || {})) c.assign[pid] = r.assign[pid].map(function (sl) { return mapSl(r, sl); }).filter(Boolean);
      return c;
    });
  }
  function ensureColors(t) {
    ensureIds(t);
    /* Anciennes roues : les couleurs de tâches venaient d'une palette commune, elles passent une fois à la palette du thème.
       Les tours déjà ouverts gardent leurs couleurs (copie faite à l'ouverture). */
    if (t.palV !== 2) { t.tasks.forEach(function (k) { delete k.color; }); t.palV = 2; }
    t.people.forEach(function (p) { if (!p.color) p.color = freeColor(PASTEL, t.people.map(function (x) { return x.color; }).filter(Boolean)); });
    t.tasks.forEach(function (k) { if (!k.color) k.color = freeColor(TPAL[t.theme] || PAL, t.tasks.map(function (x) { return x.color; }).filter(Boolean)); });
  }
  /* Prénoms déjà saisis, gardés sur l'appareil pour les proposer aux prochains tours. */
  function mergeKnown(t) {
    var low = state.known.map(function (x) { return x.toLowerCase(); });
    t.people.forEach(function (p) {
      var n = String(p.name || '').trim();
      if (!n || /^Personne \d+$/.test(n) || low.indexOf(n.toLowerCase()) >= 0) return;
      state.known.push(n); low.push(n.toLowerCase());
    });
  }
  function save() {
    var raw = JSON.stringify(state), ts = Date.now();
    try { localStorage.setItem(KEY, raw); localStorage.setItem(KEY + '.ts', String(ts)); } catch (e) { }
    try { if (window.Android && Android.saveState) Android.saveState(JSON.stringify({ ts: ts, state: raw })); } catch (e) { }
  }
  function tour() { return state.tours.filter(function (t) { return t.id === view.id; })[0]; }

  /* Petits dessins surprise : un par jour, choisis d'après le numéro de case et le thème. Rien n'est enregistré. */
  var MOTIFS = [
    function (c) { return '<polygon points="20,4 24.5,15 36,15.5 27,23 30,35 20,28.5 10,35 13,23 4,15.5 15.5,15" fill="' + c + '" stroke="#fff" stroke-width="1.5"/>'; },
    function (c) { return '<path d="M20 35C4 23 6 8 14 8c4 0 6 3 6 5 0-2 2-5 6-5 8 0 10 15-6 27z" fill="' + c + '" stroke="#fff" stroke-width="1.5"/>'; },
    function (c) { var o = ''; for (var i = 0; i < 5; i++) { var a = i * 72 * Math.PI / 180; o += '<circle cx="' + (20 + 9 * Math.sin(a)).toFixed(1) + '" cy="' + (18 - 9 * Math.cos(a)).toFixed(1) + '" r="6.5" fill="' + c + '" stroke="#fff" stroke-width="1"/>'; } return o + '<circle cx="20" cy="18" r="5" fill="#ffd54f"/><path d="M20 24v13" stroke="#2e7d32" stroke-width="2.5"/>'; },
    function (c) { return '<ellipse cx="20" cy="16" rx="11" ry="13" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><path d="M20 29l-3 4h6z" fill="' + c + '"/><path d="M20 33c-3 3 3 4 0 6" fill="none" stroke="#777" stroke-width="1.2"/>'; },
    function (c) { return '<rect x="6" y="16" width="28" height="19" rx="2" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><rect x="18" y="16" width="4" height="19" fill="#fff"/><rect x="5" y="11" width="30" height="7" rx="2" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><path d="M20 11c-6-8-12-1-6 0M20 11c6-8 12-1 6 0" fill="none" stroke="#fff" stroke-width="2"/>'; },
    function (c) { var o = ''; for (var i = 0; i < 8; i++) { var a = i * 45 * Math.PI / 180; o += '<path d="M' + (20 + 11 * Math.sin(a)).toFixed(1) + ' ' + (20 - 11 * Math.cos(a)).toFixed(1) + 'L' + (20 + 16 * Math.sin(a)).toFixed(1) + ' ' + (20 - 16 * Math.cos(a)).toFixed(1) + '" stroke="' + c + '" stroke-width="3" stroke-linecap="round"/>'; } return o + '<circle cx="20" cy="20" r="8.5" fill="#ffd54f" stroke="#fff" stroke-width="1.5"/>'; },
    function (c) { return '<path d="M26 5a15 15 0 1 0 9 22A12 12 0 0 1 26 5z" fill="' + c + '" stroke="#fff" stroke-width="1.5"/>'; },
    function (c) { return '<ellipse cx="17" cy="20" rx="12" ry="8" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><path d="M27 20l9-8v16z" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><circle cx="11" cy="18" r="1.8" fill="#fff"/>'; },
    function (c) { return '<path d="M8 32C6 14 18 6 34 6c0 16-8 28-26 26z" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><path d="M8 32L26 14" stroke="#fff" stroke-width="1.8"/>'; },
    function (c) { return '<rect x="6" y="20" width="28" height="14" rx="3" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><path d="M6 25q4 4 7 0t7 0 7 0 7 0" fill="none" stroke="#fff" stroke-width="2"/><rect x="18.5" y="11" width="3" height="9" fill="#fff"/><path d="M20 4c3 3 1 6 0 6s-3-3 0-6z" fill="#ffb300"/>'; },
    function (c) { return '<path d="M20 5c-8 0-10 8-10 15l-4 7h28l-4-7c0-7-2-15-10-15z" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><circle cx="20" cy="31" r="3.5" fill="#ffb300"/>'; },
    function (c) { var o = ''; for (var i = 0; i < 3; i++) { var a = i * 60 * Math.PI / 180; o += '<path d="M' + (20 - 15 * Math.sin(a)).toFixed(1) + ' ' + (20 + 15 * Math.cos(a)).toFixed(1) + 'L' + (20 + 15 * Math.sin(a)).toFixed(1) + ' ' + (20 - 15 * Math.cos(a)).toFixed(1) + '" stroke="' + c + '" stroke-width="3" stroke-linecap="round"/>'; } return o + '<circle cx="20" cy="20" r="3" fill="#fff"/>'; },
    function (c) { return '<circle cx="20" cy="20" r="15" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><path d="M5 20h30M20 5c-8 8-8 22 0 30M20 5c8 8 8 22 0 30" fill="none" stroke="#fff" stroke-width="1.5"/>'; },
    function (c) { return '<path d="M20 3c6 6 7 16 5 25h-10c-2-9-1-19 5-25z" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><circle cx="20" cy="14" r="3.2" fill="#fff"/><path d="M15 24l-6 8 7-3zM25 24l6 8-7-3z" fill="#ffd54f"/>'; },
    function (c) { return '<path d="M20 4l10 14h-6l9 11H7l9-11h-6z" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><rect x="18" y="29" width="4" height="8" fill="#6d4c41"/>'; },
    function (c) { return '<path d="M5 19L20 6l15 13z" fill="' + c + '" stroke="#fff" stroke-width="1.5"/><rect x="9" y="19" width="22" height="15" fill="#fff" stroke="' + c + '" stroke-width="1.5"/><rect x="17" y="24" width="6" height="10" fill="' + c + '"/>'; }
  ];
  var POOLS = [[14, 0, 10, 4, 1, 11], [11, 0, 6, 14, 1, 4], [9, 4, 1, 5, 8, 2], [15, 0, 1, 5, 8, 2], [13, 0, 12, 1, 3, 4], [2, 8, 5, 3, 14, 1], [9, 3, 4, 0, 1, 10],
    [7, 5, 0, 3, 1, 12], [6, 0, 1, 11, 13, 3], [3, 0, 1, 12, 4, 9], [1, 15, 2, 5, 0, 4], [12, 0, 1, 5, 13, 3], [0, 1, 5, 15, 8, 12], [13, 15, 5, 6, 14, 0]];
  function surprise(t, n) {
    var pool = POOLS[t.theme] || POOLS[0], k = pool.length, m = pool[n % k], col = PAL[(n + Math.floor(n / k)) % PAL.length];
    return '<svg class="sur" viewBox="0 0 40 40" aria-hidden="true" data-m="' + m + '" data-c="' + col + '">' + MOTIFS[m](col) + '</svg>';
  }
  function theme(t) { return THEMES[t.theme] || THEMES[0]; }
  /* Calendrier par dates : t.cal = { type: 'dates', start }. Sans t.cal, la roue compte les tours. */
  function now() { return window.__fakeNow ? new Date(window.__fakeNow) : new Date(); }
  function isDates(t) { return !!(t.cal && t.cal.type === 'dates'); }
  function calStart(t) { if (isDates(t) && !t.cal.start) t.cal.start = L.ymd(now()); return t.cal && t.cal.start; }
  function nOpen(t) { return Object.keys(t.opened).length; }
  function caseLabel(t, n) { return isDates(t) ? new Date(L.addDays(calStart(t), n) + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Case ' + (n + 1); }
  function newTour() {
    return {
      id: uid(), name: 'Nouvelle roue', theme: 3, icon: 'Balai', cases: 30, mode: 'ordre',
      people: [], tasks: [],
      opened: {}, plan: null, history: []
    };
  }
  function go(name, id) { if (view.name === 'edit' && tour()) { mergeKnown(tour()); save(); } view = { name: name, id: id }; render(); window.scrollTo(0, 0); }
  window.__back = function () {
    if ($dlg.innerHTML) { closeDlg(); return true; }
    if (view.name === 'home') return false;
    if (view.name === 'wheel') go('cal', view.id); else go('home');
    return true;
  };

  function closeDlg() { $dlg.innerHTML = ''; }
  function dialog(title, body, buttons) {
    $dlg.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div><b>' + esc(title) + '</b><div>' + body + '</div><div class="btns">' +
      buttons.map(function (b, i) { return '<button class="' + (b.cls || '') + '" data-dlg="' + i + '">' + esc(b.label) + '</button>'; }).join('') + '</div></div></div>';
    $dlg.querySelectorAll('[data-dlg]').forEach(function (el) {
      el.onclick = function () { var b = buttons[+el.getAttribute('data-dlg')]; if (!b.keep) closeDlg(); if (b.fn) b.fn(); };
    });
  }
  function confirmBox(msg, label, fn) { dialog('Confirmer', '<p>' + esc(msg) + '</p>', [{ label: 'Annuler', cls: 'sec' }, { label: label, cls: 'warn', fn: fn }]); }

  /* ---- Accueil ---- */
  function renderHome() {
    var h = '<div class="top"><img class="appic" src="icone.png" alt="" width="40" height="40"><h1><img class="logo" src="logo-blanc.svg" alt="Akiletour?"></h1><button data-act="io" aria-label="Exporter ou importer">Exporter / importer</button></div>';
    if (!state.tours.length) h += '<p class="note">Aucune roue pour le moment. Créez-en une : choisissez les personnes, les options, et ouvrez une case à chaque tour.</p>';
    state.tours.forEach(function (t) {
      var th = theme(t), done = Object.keys(t.opened).length;
      h += '<button class="card" style="background:' + mix(th[1], '#ffffff', 0.78) + ';color:' + mix(th[1], '#000000', 0.62) + '" data-act="open" data-id="' + t.id + '"><span class="ic">' + ic(t.icon, 30, mix(th[1], '#000000', 0.55)) + '</span><span><b>' + esc(t.name) + '</b><small>' +
        t.people.length + ' pers. · ' + t.tasks.length + ' option' + (t.tasks.length > 1 ? 's' : '') + ' · ' + (isDates(t) ? done + ' jour' + (done > 1 ? 's' : '') + ' ouvert' + (done > 1 ? 's' : '') : done + '/' + t.cases + ' cases') + ' · ' + (t.mode === 'hasard' ? 'hasard équitable' : 'ordre précis') + '</small></span></button>';
    });
    h += '<button class="fab" data-act="new">+ Nouvelle roue</button>';
    h += '<div class="row" style="margin-top:14px"><button class="sec" data-act="help">Comment ça marche</button><button class="sec" data-act="privacy">Confidentialité</button></div>';
    $app.innerHTML = h;
  }

  /* ---- Réglages ---- */
  /* Réordonner : personnes (ordre d'affichage et ordre précis) et options. Les tours passés gardent leur résultat. */
  function configured(t) { return t.people.length > 0 && t.tasks.length > 0; }
  function moveItem(arr, from, to) { var x = arr.splice(from, 1)[0]; arr.splice(to, 0, x); }
  function reorderPeople(t, from, to) {
    moveItem(t.people, from, to);
    /* Ordre précis : la suite du cycle suit le nouvel ordre ; le point de départ et les tours déjà faits ne bougent pas. */
    if (t.mode === 'ordre' && t.plan && t.plan.order.length === t.people.length) t.plan.order = t.people.map(function (p) { return p.id; });
  }
  /* Réordonner ne touche pas aux tours passés : ils désignent leurs options par id (copie topts). */
  function reorderTasks(t, from, to) { moveItem(t.tasks, from, to); }
  function applyReorder(t, kind, from, to) {
    if (from === to) return;
    if (kind === 'p') reorderPeople(t, from, to); else reorderTasks(t, from, to);
    save(); renderEdit();
  }
  function setupDrag(t) {
    $app.querySelectorAll('.grip').forEach(function (g) {
      var kind = g.getAttribute('data-grip'), from = +g.getAttribute('data-i');
      g.onkeydown = function (e) {
        var n = kind === 'p' ? t.people.length : t.tasks.length, to = e.key === 'ArrowUp' ? from - 1 : e.key === 'ArrowDown' ? from + 1 : -1;
        if (to < 0 || to >= n) return; e.preventDefault(); applyReorder(t, kind, from, to);
        var again = $app.querySelector('.grip[data-grip="' + kind + '"][data-i="' + to + '"]'); if (again) again.focus();
      };
      g.onpointerdown = function (e) {
        e.preventDefault();
        var row = g.closest('.chip'), list = row.parentNode, rows = [].slice.call(list.children), dragging = true;
        row.classList.add('drag');
        var move = function (ev) {
          if (!dragging) return;
          if (ev.clientY < 70) window.scrollBy(0, -14); else if (ev.clientY > innerHeight - 70) window.scrollBy(0, 14);
          var others = [].slice.call(list.children).filter(function (x) { return x !== row; }), before = null;
          for (var i = 0; i < others.length; i++) { var b = others[i].getBoundingClientRect(); if (ev.clientY < b.top + b.height / 2) { before = others[i]; break; } }
          list.insertBefore(row, before);
        };
        var up = function () {
          if (!dragging) return; dragging = false;
          document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
          row.classList.remove('drag');
          var to = [].slice.call(list.children).indexOf(row);
          applyReorder(t, kind, from, to);
        };
        document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
      };
    });
  }
  function renderEdit() {
    var t = tour(), th = theme(t);
    var h = '<div class="top"><button data-act="back" aria-label="Retour">‹</button><h1>Réglages</h1></div>';
    h += '<div class="sec-t">Nom de la roue</div><div class="row"><input type="text" id="f-name" value="' + esc(t.name) + '" aria-label="Nom de la roue"></div>';
    h += '<div class="sec-t">Thème (' + THEMES.length + ' au choix)</div><div class="sw">' + THEMES.map(function (x, i) {
      return '<button style="background:' + x[1] + '" data-act="theme" data-i="' + i + '" aria-pressed="' + (t.theme === i) + '" aria-label="Thème ' + esc(x[0]) + '"></button>';
    }).join('') + '</div>';
    h += '<div class="sec-t">Icône de la roue</div><div class="icons">' + Object.keys(ICONS).map(function (n) {
      return '<button data-act="icon" data-n="' + esc(n) + '" aria-pressed="' + (t.icon === n) + '" aria-label="' + esc(n) + '">' + ic(n, 26, '#004d52') + '</button>';
    }).join('') + '</div>';
    var locked = nOpen(t) > 0;
    h += '<div class="sec-t">Calendrier</div><div class="row"><select id="f-cal" aria-label="Type de calendrier"' + (locked ? ' disabled' : '') + '><option value="n"' + (!isDates(t) ? ' selected' : '') + '>Nombre de tours</option><option value="d"' + (isDates(t) ? ' selected' : '') + '>Dates (un calendrier sans fin)</option></select></div>';
    if (locked) h += '<p class="note">Le type de calendrier est verrouillé : des cases sont déjà ouvertes et l\'historique en dépend. Il se change seulement tant qu\'aucune case n\'est ouverte.</p>';
    if (isDates(t)) h += '<div class="sec-t">Premier jour</div><div class="row"><input type="date" id="f-start" value="' + calStart(t) + '" aria-label="Premier jour"' + (locked ? ' disabled' : '') + '></div><p class="note">Une case par jour, sans fin. Seule la case du jour s\'ouvre. Un jour non ouvert reste fermé, sans bloquer les suivants.</p>';
    else h += '<div class="sec-t">Nombre de cases du calendrier</div><div class="row stepper"><button class="sec" id="f-cm" aria-label="Une case de moins">−</button><input type="number" id="f-cases" min="1" max="100" inputmode="numeric" value="' + t.cases + '" aria-label="Nombre de cases"><button class="sec" id="f-cp" aria-label="Une case de plus">+</button></div>';
    h += '<div class="sec-t">Mode</div><div class="row"><select id="f-mode" aria-label="Mode"><option value="ordre"' + (t.mode === 'ordre' ? ' selected' : '') + '>Ordre précis (départ au hasard)</option><option value="hasard"' + (t.mode === 'hasard' ? ' selected' : '') + '>Hasard équitable (nouvel ordre à chaque cycle)</option></select></div>';
    h += '<div class="sec-t">Personnes (' + t.people.length + ')</div>' + '<div class="olist" data-list="p">' + t.people.map(function (p, i) {
      return '<div class="chip" data-row="' + i + '"><button class="grip" data-grip="p" data-i="' + i + '" aria-label="Déplacer ' + esc(p.name) + ' (glisser, ou flèches haut et bas)">⠿</button><span class="dot" style="background:' + p.color + ';border:1px solid #0003"></span><input type="text" data-p="' + i + '" value="' + esc(p.name) + '" aria-label="Personne ' + (i + 1) + '"><button class="sec" data-act="delp" data-i="' + i + '" aria-label="Retirer ' + esc(p.name) + '">✕</button></div>';
    }).join('') + '</div><button class="sec fab" data-act="addp">+ Ajouter une personne</button>' + suggestions(t);
    h += '<div class="sec-t">Options (' + t.tasks.length + ')</div>' + '<div class="olist" data-list="k">' + t.tasks.map(function (k, i) {
      return '<div class="chip" data-row="' + i + '"><button class="grip" data-grip="k" data-i="' + i + '" aria-label="Déplacer ' + esc(k.name) + ' (glisser, ou flèches haut et bas)">⠿</button><span class="dot" style="background:' + k.color + '"></span><input type="text" data-k="' + i + '" value="' + esc(k.name) + '" aria-label="Option ' + (i + 1) + '"><button class="sec" data-act="ikon" data-i="' + i + '" aria-label="Icône de ' + esc(k.name) + '">' + ic(k.icon, 22, '#004d52') + '</button><button class="sec" data-act="delk" data-i="' + i + '" aria-label="Retirer ' + esc(k.name) + '">✕</button></div>';
    }).join('') + '</div><button class="sec fab" data-act="addk">+ Ajouter une option</button>';
    if (!t.people.length || !t.tasks.length) h += '<p class="note" id="need" style="font-weight:700">Ajoutez au moins une personne et une option pour ouvrir le calendrier.</p>';
    h += '<p class="note">' + planText(t) + '</p>';
    h += '<button class="fab" data-act="cal">Voir le calendrier</button><button class="fab warn" data-act="deltour">Supprimer cette roue</button>';
    $app.innerHTML = h;
    setupDrag(t);
    var nm = document.getElementById('f-name'); nm.oninput = function () { t.name = nm.value; save(); };
    var fc = document.getElementById('f-cal'); fc.onchange = function () { if (fc.value === 'd') t.cal = { type: 'dates', start: L.ymd(now()) }; else delete t.cal; save(); renderEdit(); };
    var fs = document.getElementById('f-start'); if (fs) fs.onchange = function () { if (/^\d{4}-\d\d-\d\d$/.test(fs.value)) { t.cal.start = fs.value; save(); } };
    var cs = document.getElementById('f-cases'); if (cs) cs.onchange = function () { t.cases = Math.max(1, Math.min(100, parseInt(cs.value, 10) || 30)); cs.value = t.cases; save(); };
    /* Boutons − et + : une case de plus ou de moins, sans descendre sous le nombre de cases déjà ouvertes. */
    var step = !cs ? null : function (d) { var low = Math.max(1, Object.keys(t.opened).length); t.cases = Math.max(low, Math.min(100, (parseInt(cs.value, 10) || t.cases) + d)); cs.value = t.cases; save(); };
    if (cs) document.getElementById('f-cm').onclick = function () { step(-1); };
    if (cs) document.getElementById('f-cp').onclick = function () { step(1); };
    var md = document.getElementById('f-mode'); md.onchange = function () { t.mode = md.value; t.plan = null; save(); };
    $app.querySelectorAll('[data-p]').forEach(function (el) {
      el.oninput = function () { t.people[+el.getAttribute('data-p')].name = el.value; save(); };
      el.onchange = function () { mergeKnown(t); save(); };
    });
    $app.querySelectorAll('[data-k]').forEach(function (el) { el.oninput = function () { t.tasks[+el.getAttribute('data-k')].name = el.value; save(); }; });
  }
  function suggestions(t) {
    var cur = t.people.map(function (p) { return String(p.name).trim().toLowerCase(); });
    var list = state.known.filter(function (n) { return cur.indexOf(n.toLowerCase()) < 0; });
    if (!list.length) return '';
    return '<div class="sec-t">Personnes déjà utilisées</div><div class="sugg">' + list.map(function (n) {
      return '<span class="sg"><button data-act="sugg" data-n="' + esc(n) + '" aria-label="Ajouter ' + esc(n) + '">+ ' + esc(n) + '</button><button class="x" data-act="forget" data-n="' + esc(n) + '" aria-label="Retirer ' + esc(n) + ' de la liste">✕</button></span>';
    }).join('') + '</div>';
  }
  function planText(t) {
    var n = t.people.length, m = t.tasks.length;
    if (!n || !m) return 'Ajoutez au moins une personne et une option.';
    var slots = L.buildSlots(n, m), rests = slots.filter(function (s) { return s.type === 'rest'; }).length;
    return 'La roue a ' + slots.length + ' parts égales' + (rests ? ' dont ' + rests + ' repos' : '') + '. Sur un cycle de ' + (n >= m ? n : n) + ' tours, chacun fait chaque option une fois' + (rests ? ' et les repos sont partagés' : '') + '.';
  }

  /* ---- Calendrier ---- */
  function renderDateCal(t, th) {
    var today = L.ymd(now()), st = calStart(t), todayIdx = L.dayIndex(st, today), v = view.m;
    if (!v) { var b = todayIdx >= 0 ? today : st; v = view.m = { y: +b.slice(0, 4), m: +b.slice(5, 7) - 1 }; }
    var h = '<div class="top" style="background:' + th[1] + '"><button data-act="back" aria-label="Retour">‹</button><h1>' + esc(t.name) + '</h1><button data-act="edit">Réglages</button></div>';
    var openToday = !!t.opened[todayIdx];
    h += '<p class="note">' + (todayIdx < 0 ? 'Le calendrier commence le ' + new Date(st + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + '.' : openToday ? 'La case du jour est ouverte. Revenez demain.' : 'Ouvrez la case du jour. Un jour non ouvert reste fermé et ne bloque pas les suivants.') + '</p>';
    var ty = +today.slice(0, 4), tm = +today.slice(5, 7) - 1;
    if (v.y !== ty || v.m !== tm) h += '<button class="sec fab" data-act="mtoday" style="margin:0 16px 6px">Revenir à aujourd\'hui</button>';
    h += '<div class="calnav"><button class="sec" data-act="mprev" aria-label="Mois précédent">‹</button><b id="monthname">' + new Date(Date.UTC(v.y, v.m, 1, 12)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }) + '</b><button class="sec" data-act="mnext" aria-label="Mois suivant">›</button></div>';
    h += '<div class="grid dgrid">' + ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(function (d) { return '<span class="dow">' + d + '</span>'; }).join('');
    L.monthGrid(v.y, v.m).forEach(function (day) {
      if (!day) { h += '<span></span>'; return; }
      var i = L.dayIndex(st, day), dn = +day.slice(8), open = i >= 0 && !!t.opened[i], isToday = day === today, canOpen = isToday && i >= 0 && !open;
      var state = open ? ', ouverte' : canOpen ? ', à ouvrir' : i < 0 ? ', avant le début' : day < today ? ', non ouverte, reste fermée' : ', verrouillée';
      h += '<button class="case dc' + (open ? ' open' : '') + (canOpen ? ' next' : '') + (day > today ? ' locked' : '') + ((day < today || i < 0) && !open ? ' missed' : '') + '" style="background:' + th[1] + '" data-act="dcase" data-d="' + day + '" ' + (!open && !canOpen ? 'aria-disabled="true"' : '') +
        ' aria-label="' + dn + ' ' + new Date(day + 'T12:00:00').toLocaleDateString('fr-FR', { month: 'long' }) + state + '">' + (open ? '<span class="in" style="background:' + th[2] + '">' + surprise(t, i) + '<span class="ck">✓</span></span><span class="door">' + dn + '</span>' : '<span class="dn">' + dn + '</span>') + '</button>';
    });
    h += '</div><button class="fab sec" data-act="hist">Historique et compteurs</button>';
    $app.innerHTML = h;
  }
  function renderCal() {
    var t = tour(), th = theme(t), next = Object.keys(t.opened).length, h;
    if (isDates(t)) return renderDateCal(t, th);
    h = '<div class="top" style="background:' + th[1] + '"><button data-act="back" aria-label="Retour">‹</button><h1>' + esc(t.name) + '</h1><button data-act="edit">Réglages</button></div>';
    if (next >= t.cases) h += '<p class="note">Calendrier terminé. Vous pouvez le recommencer : l\'historique est gardé.</p><button class="fab" data-act="restart">Recommencer le calendrier</button>';
    else h += '<p class="note">Case suivante : n°' + (next + 1) + '. Seule cette case peut s\'ouvrir.</p>';
    h += '<div class="grid">';
    for (var i = 0; i < t.cases; i++) {
      var open = !!t.opened[i], isNext = i === next;
      h += '<button class="case' + (open ? ' open' : '') + (isNext ? ' next' : '') + (!open && !isNext ? ' locked' : '') + '" style="background:' + th[1] + '" data-act="case" data-i="' + i + '" ' + (!open && !isNext ? 'aria-disabled="true"' : '') +
        ' aria-label="Case ' + (i + 1) + (open ? ', ouverte' : isNext ? ', à ouvrir' : ', verrouillée') + '"><span class="in" style="background:' + th[2] + '">' + (open ? surprise(t, i) + '<b class="nn">n°' + (i + 1) + '</b>' : '') + '</span><span class="door">' + (i + 1) + '</span></button>';
    }
    h += '</div><button class="fab sec" data-act="hist">Historique et compteurs</button>';
    $app.innerHTML = h;
  }

  /* ---- Tirage ---- */
  /* Calcule qui fait quoi avec les seules personnes présentes. Les absents sortent de la roue pour ce tour. */
  function redraw(t, res) {
    var present = res.order.filter(function (id) { return res.absent.indexOf(id) < 0; });
    if (!res.validated) { res.topts = snapTasks(t); res.tcolors = t.tasks.map(function (k) { return k.color; }); }
    res.assign = {}; res.order.forEach(function (id) { res.assign[id] = []; });
    res.slots = []; res.slotPerson = [];
    if (!present.length || !t.tasks.length) return;
    var slots = L.buildSlots(present.length, t.tasks.length), shift = L.bestShift(present, slots, res.shift, normHistory(t), t.tasks.length, res.absent), by = L.assign(present, slots, shift).byPerson;
    res.slots = slots.map(function (s) { return { type: s.type, task: s.task }; });
    slots.forEach(function (s, i) { for (var pid in by) if (by[pid].indexOf(s) >= 0) res.slotPerson[i] = pid; });
    for (var pid in by) res.assign[pid] = by[pid].map(function (s) { return { type: s.type, task: s.task }; });
  }
  function drawNext(t, idx) {
    var n = idx === undefined ? Object.keys(t.opened).length : idx;
    if (t.opened[n]) return t.opened[n];
    var ids = t.people.map(function (p) { return p.id; }), slots = L.buildSlots(ids.length, t.tasks.length);
    var planBefore = t.plan ? JSON.parse(JSON.stringify(t.plan)) : null;
    var valid = t.plan && t.plan.order.length === ids.length && t.plan.order.every(function (x) { return ids.indexOf(x) >= 0; });
    if (!valid) { t.plan = L.newPlan(ids, t.mode, Math.random); planBefore = null; }
    var res = {
      n: n, absent: [], validated: false, ts: Date.now(), order: t.plan.order.slice(), shift: L.currentShift(t.plan),
      names: t.people.reduce(function (o, p) { o[p.id] = p.name; return o; }, {}),
      pcolors: t.people.reduce(function (o, p) { o[p.id] = p.color; return o; }, {}),
      tcolors: t.tasks.map(function (k) { return k.color; }), topts: snapTasks(t), planBefore: planBefore
    };
    redraw(t, res);
    t.plan = L.advance(t.plan, ids, slots, t.mode, Math.random);
    t.opened[n] = res; save();
    return res;
  }
  function personColor(res, pid) { return (res.pcolors && res.pcolors[pid]) || PASTEL[0]; }
  function slotInfo(t, res, i) {
    var s = res.slots[i];
    if (s.type === 'rest') { var k = 0; for (var j = 0; j < i; j++) if (res.slots[j].type === 'rest') k++; return { name: 'Repos ' + (k + 1), icon: 'Lit', color: REST_COLOR }; }
    var sn = (res.topts && res.topts[s.task]) || null;
    var tk = sn || t.tasks[s.task] || { name: '?', icon: 'Roue' };
    return { name: tk.name, icon: tk.icon || (sn && sn.icon) || 'Roue', color: (res.tcolors && res.tcolors[s.task]) || (sn && sn.color) || PAL[s.task % PAL.length] };
  }
  function ink(hex) { var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#1b1b1b' : '#fff'; }
  function pt(r, a) { var x = a * Math.PI / 180; return [(r * Math.sin(x)).toFixed(2), (-r * Math.cos(x)).toFixed(2)]; }
  function sector(r0, r1, a0, a1) {
    var p0 = pt(r1, a0), p1 = pt(r1, a1), p2 = pt(r0, a1), p3 = pt(r0, a0), big = (a1 - a0) > 180 ? 1 : 0;
    return 'M' + p0 + 'A' + r1 + ' ' + r1 + ' 0 ' + big + ' 1 ' + p1 + 'L' + p2 + (r0 ? 'A' + r0 + ' ' + r0 + ' 0 ' + big + ' 0 ' + p3 : '') + 'Z';
  }
  function wrapLabel(name, maxChars) {
    var words = String(name).split(/\s+/), lines = [''], i;
    for (i = 0; i < words.length; i++) {
      var cur = lines[lines.length - 1];
      if (cur && (cur + ' ' + words[i]).length > maxChars && lines.length < 3) lines.push(words[i]);
      else lines[lines.length - 1] = cur ? cur + ' ' + words[i] : words[i];
    }
    return lines;
  }
  function wheelSvg(t, res) {
    var n = res.slots.length, step = 360 / n, inner = '', outer = '', defs = '', i;
    for (i = 0; i < n; i++) {
      var a0 = i * step, a1 = (i + 1) * step, mid = (a0 + a1) / 2, info = slotInfo(t, res, i), ik = ink(info.color);
      inner += '<path d="' + sector(24, 150, a0, a1) + '" fill="' + info.color + '" stroke="#fff" stroke-width="2"/>';
      /* Libellé entier, sur une à trois lignes. Pictogramme et texte grandissent avec la part (jusqu'à 5 parts : grands),
         et un vrai espace (gap) les sépare : bloc centré sur la part, pictogramme au-dessus du texte. */
      var rr = n > 8 ? 106 : (n > 5 ? 100 : 94), c = pt(rr, mid), chord = 2 * rr * Math.sin(step * Math.PI / 360) * 0.88;
      var base = n <= 5 ? 15 : n <= 7 ? 13.5 : n <= 9 ? 11.5 : 9.5;
      var lines = wrapLabel(info.name, Math.max(5, Math.floor(chord / (base * 0.58)))), longest = 0;
      lines.forEach(function (l) { longest = Math.max(longest, l.length); });
      var fs = Math.max(6.5, Math.min(base, chord / (longest * 0.6))), lh = fs * 1.18;
      var isz = Math.max(15, Math.min(n <= 5 ? 34 : n <= 7 ? 28 : 22, chord * 0.42)), gap = Math.max(4, fs * 0.45);
      var H = isz + gap + lines.length * lh, top = -H / 2;
      var ix = -isz / 2, iy = top;
      inner += '<g transform="translate(' + (+c[0]).toFixed(1) + ' ' + (+c[1]).toFixed(1) + ')"><g transform="translate(' + ix.toFixed(1) + ' ' + iy.toFixed(1) + ') scale(' + (isz / 24).toFixed(3) + ')">' + ic(info.icon, 24, ik).replace(/^<svg[^>]*>/, '<g fill="none" stroke="' + ik + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">').replace(/<\/svg>$/, '</g>') + '</g>' +
        lines.map(function (l, li) { return '<text y="' + (top + isz + gap + fs * 0.9 + li * lh).toFixed(1) + '" text-anchor="middle" font-size="' + fs.toFixed(1) + '" font-weight="700" fill="' + ik + '">' + esc(l) + '</text>'; }).join('') + '</g>';
    }
    /* Anneau extérieur : une seule plage par personne quand ses parts se suivent. */
    var groups = [];
    for (i = 0; i < n; i++) {
      var g = groups[groups.length - 1];
      if (g && g.pid === res.slotPerson[i] && !(groups.length === 1 && false)) g.to = i + 1; else groups.push({ pid: res.slotPerson[i], from: i, to: i + 1 });
    }
    if (groups.length === 1 && n > 1) { groups = []; for (i = 0; i < n; i++) groups.push({ pid: res.slotPerson[i], from: i, to: i + 1 }); }
    groups.forEach(function (g, gi) {
      var a0 = g.from * step, a1 = g.to * step, mid = (a0 + a1) / 2, name = res.names[g.pid] || '?', col = personColor(res, g.pid);
      var bottom = mid > 90 && mid < 270, r = bottom ? 175 : 163;
      var q0 = pt(r, a0 + 1.5), q1 = pt(r, a1 - 1.5), big = (a1 - a0 - 3) > 180 ? 1 : 0;
      var arc = bottom ? 'M' + q1 + 'A' + r + ' ' + r + ' 0 ' + big + ' 0 ' + q0 : 'M' + q0 + 'A' + r + ' ' + r + ' 0 ' + big + ' 1 ' + q1;
      var arcLen = r * (a1 - a0 - 3) * Math.PI / 180, fs = Math.max(7, Math.min(15, arcLen / (name.length * 0.62)));
      outer += '<path d="' + sector(150, 192, a0, a1) + '" fill="' + col + '" stroke="#fff" stroke-width="2"/>';
      defs += '<path id="arc' + gi + '" d="' + arc + '"/>';
      outer += '<text font-size="' + fs.toFixed(1) + '" font-weight="700" fill="' + ink(col) + '" text-anchor="middle"><textPath href="#arc' + gi + '" startOffset="50%">' + esc(name) + '</textPath></text>';
    });
    return '<svg class="wheel" viewBox="-206 -208 412 424" role="img" aria-label="Roue : ' + res.slots.map(function (s, i) { return esc((res.names[res.slotPerson[i]] || '?') + ', ' + slotInfo(t, res, i).name); }).join(' ; ') + '"><defs>' + defs + '<filter id="wsh" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter><filter id="wsh2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter><radialGradient id="wgr" cx="40%" cy="32%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></radialGradient></defs>' +
      '<circle class="wsh" r="192" cy="11" fill="#000" opacity=".3" filter="url(#wsh)"/>' +
      '<g class="spin" id="spin">' + outer + '</g>' + '<circle class="wsh2" r="150" cy="8" fill="#000" opacity=".5" filter="url(#wsh2)" pointer-events="none"/>' + inner + '<circle r="192" fill="url(#wgr)" pointer-events="none"/>' +
      '<circle r="24" fill="#004d52" stroke="#fff" stroke-width="3"/><path d="M-9 -26 L9 -26 L0 -14 Z" fill="#ffb300" stroke="#004d52" transform="translate(0 -170)"/></svg>';
  }
  /* Après la rotation, les personnes apparaissent l'une après l'autre, vite (70 ms d'écart). */
  function revealList() {
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var items = [].slice.call(document.querySelectorAll('#assign.stag > li'));
    items.forEach(function (li, i) { setTimeout(function () { li.classList.add('in'); }, reduce ? 0 : 70 * i); });
  }
  function spinWheel(done) {
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var sp = document.getElementById('spin'); if (!sp) return;
    var turns = 3 * 360 + Math.round(Math.random() * 40);
    sp.style.transition = 'none'; sp.style.transform = 'rotate(' + (-turns) + 'deg)';
    void sp.getBoundingClientRect();
    sp.style.transition = reduce ? 'none' : 'transform 2.8s cubic-bezier(.15,.7,.2,1)'; sp.style.transform = 'rotate(0deg)';
    setTimeout(function () { if (done) done(); }, reduce ? 0 : 2900);
  }
  function renderWheel() {
    var t = tour(), res = t.opened[view.n], th = theme(t), mode = view.anim; view.anim = false;
    var h = '<div class="top" style="background:' + th[1] + '"><button data-act="cal" aria-label="Retour au calendrier">‹</button><h1>' + caseLabel(t, res.n) + '</h1></div>';
    var empty = !res.slots.length;
    if (mode === 'open') h += '<div class="bigcase" id="bigcase"><div class="in" style="background:' + th[2] + '">' + surprise(t, res.n) + '</div><div class="door">' + (isDates(t) ? +L.addDays(calStart(t), res.n).slice(8) : res.n + 1) + '</div></div><div id="wheelbox" style="display:none">' + (empty ? '' : wheelSvg(t, res)) + '</div>';
    else h += '<div id="wheelbox">' + (empty ? '<p class="note">Tout le monde est absent : pas de roue pour ce tour.</p>' : wheelSvg(t, res)) + '</div>';
    h += '<div id="after"' + (mode === 'open' ? ' style="visibility:hidden"' : '') + '><ul class="list' + (mode === 'open' || mode === 'respin' ? ' stag' : '') + '" id="assign">' + t.people.map(function (p) {
      if (!res.assign[p.id]) return '';
      var isAbs = res.absent.indexOf(p.id) >= 0;
      var items = res.assign[p.id].map(function (s) { var i = res.slots.findIndex(function (x, j) { return res.slotPerson[j] === p.id && x.type === s.type && x.task === s.task; }); return slotInfo(t, res, i < 0 ? 0 : i); });
      return '<li><span class="dot" style="background:' + personColor(res, p.id) + ';border:1px solid #0003"></span><span class="who"><b>' + esc(p.name) + '</b><small>' + (isAbs ? 'Absent, pas dans la roue' : items.map(function (x) { return esc(x.name); }).join(', ')) + '</small></span>' +
        (res.validated ? '' : '<button class="abs" data-act="abs" data-p="' + p.id + '" aria-pressed="' + isAbs + '">Absent</button>') + '</li>';
    }).join('') + '</ul>';
    if (!res.validated) h += '<button class="fab" data-act="valid">Valider ce tour</button><button class="fab sec" data-act="cal">Fermer sans valider</button>';
    else h += '<p class="note">Tour validé.</p>';
    h += '</div>';
    $app.innerHTML = h;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (mode === 'open') {
      setTimeout(function () {
        var b = document.getElementById('bigcase'), w = document.getElementById('wheelbox'); if (!b || !w) return;
        b.style.display = 'none'; w.style.display = 'block';
        spinWheel(function () { var af = document.getElementById('after'); if (af) af.style.visibility = 'visible'; revealList(); });
      }, reduce ? 0 : 1300);
    } else if (mode === 'respin' && !empty) spinWheel(revealList);
  }

  /* ---- Historique ---- */
  /* Donut SVG : parts par option (couleurs des options). */
  function donut(vals, cols, size) {
    var tot = vals.reduce(function (x, y) { return x + y; }, 0), r = 40, c = 2 * Math.PI * r, off = 0, o = '';
    if (!tot) return '<svg viewBox="0 0 100 100" width="' + size + '" height="' + size + '" aria-hidden="true"><circle cx="50" cy="50" r="40" fill="none" stroke="#e6e0d0" stroke-width="16"/></svg>';
    vals.forEach(function (v, i) {
      if (!v) return; var len = c * v / tot;
      o += '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="' + cols[i] + '" stroke-width="16" stroke-dasharray="' + len.toFixed(2) + ' ' + (c - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 50 50)"/>';
      off += len;
    });
    return '<svg viewBox="0 0 100 100" width="' + size + '" height="' + size + '" role="img" aria-label="Répartition des options">' + o + '<text x="50" y="55" text-anchor="middle" font-size="18" font-weight="700" fill="#004d52">' + tot + '</text></svg>';
  }
  function renderHist() {
    var t = tour(), th = theme(t), st = L.stats(normHistory(t, true), t.people, statOpts(t)), n = t.history.length;
    var ids = t.people.map(function (p) { return p.id; }), so = statOpts(t), cols = so.map(function (k) { return k.color || '#888'; });
    var perTask = so.map(function (k, i) { return t.people.reduce(function (x, p) { return x + st[p.id].tasks[i]; }, 0); });
    var rests = t.people.reduce(function (x, p) { return x + st[p.id].rests; }, 0), abs = t.people.reduce(function (x, p) { return x + st[p.id].absent; }, 0);
    var h = '<div class="top" style="background:' + th[1] + '"><button data-act="cal" aria-label="Retour">‹</button><h1>Historique</h1></div>';
    /* Chiffres clés + avancement */
    var dm = isDates(t), pct = t.cases ? Math.round(100 * n / t.cases) : 0;
    h += '<div class="tiles"><div class="tile"><b>' + n + '</b><span>tour' + (n > 1 ? 's' : '') + ' validé' + (n > 1 ? 's' : '') + '</span></div>' +
      (dm ? '<div class="tile"><b>' + nOpen(t) + '</b><span>jour' + (nOpen(t) > 1 ? 's' : '') + ' ouvert' + (nOpen(t) > 1 ? 's' : '') + '</span></div>' : '<div class="tile"><b>' + pct + ' %</b><span>de la roue (' + n + '/' + t.cases + ')</span></div>') +
      '<div class="tile"><b>' + abs + '</b><span>absence' + (abs > 1 ? 's' : '') + ' notée' + (abs > 1 ? 's' : '') + '</span></div></div>';
    if (!dm) h += '<div class="frise" aria-label="Avancement des cases">' + Array.apply(null, Array(t.cases)).map(function (_, i) {
      return '<i class="' + (i < n ? 'fait' : (t.opened[i] ? 'ouvert' : '')) + '" style="' + (i < n ? 'background:' + th[1] : '') + '"></i>';
    }).join('') + '</div>';
    if (!n) h += '<p class="note">Rien pour l\'instant : validez un premier tour pour voir apparaître les graphiques et les paliers.</p>';
    /* Répartition */
    if (n) {
      h += '<div class="sec-t">Répartition des options</div><p class="note" style="margin:0 16px">Attributions validées dans l\'appli : chaque tour valide une part par option. Les repos sont comptés à part et une personne marquée absente n\'a rien d\'attribué ce tour-là.</p><div class="card2 donutbox">' + donut(perTask, cols, 130) + '<ul class="leg">' + so.map(function (k, i) {
        return '<li><span class="dot" style="background:' + cols[i] + '"></span>' + esc(k.name) + (k.removed ? ' <small>(retirée)</small>' : '') + ' <b>' + perTask[i] + '</b></li>';
      }).join('') + (rests ? '<li><span class="dot" style="background:#e6e0d0"></span>Repos <b>' + rests + '</b></li>' : '') + '</ul></div>';
      /* Par personne : barres empilées aux couleurs des options */
      var mx = 1; t.people.forEach(function (p) { var tot = st[p.id].tasks.reduce(function (x, y) { return x + y; }, 0) + st[p.id].rests; if (tot > mx) mx = tot; });
      h += '<div class="sec-t">Répartition par personne</div><div class="card2">' + t.people.map(function (p) {
        var s = st[p.id], bars = s.tasks.map(function (x, i) { return x ? '<span style="width:' + (100 * x / mx).toFixed(1) + '%;background:' + cols[i] + '" title="' + esc(so[i].name + (so[i].removed ? ' (retirée)' : '')) + ' : ' + x + '">' + x + '</span>' : ''; }).join('') +
          (s.rests ? '<span style="width:' + (100 * s.rests / mx).toFixed(1) + '%;background:#e6e0d0;color:#555" title="Repos : ' + s.rests + '">' + s.rests + '</span>' : '');
        return '<div class="pbar"><div class="pn"><span class="dot" style="background:' + (p.color || '#ccc') + '"></span>' + esc(p.name) + (s.absent ? ' <small>· ' + s.absent + ' absence' + (s.absent > 1 ? 's' : '') + '</small>' : '') + '</div><div class="bar">' + (bars || '<em>pas encore</em>') + '</div></div>';
      }).join('') + '<div class="leg2">' + so.map(function (k, i) { return '<span><span class="dot" style="background:' + cols[i] + '"></span>' + esc(k.name) + (k.removed ? ' (retirée)' : '') + '</span>'; }).join('') + '</div></div>';
    }
    /* Paliers */
    var bd = L.badges(normHistory(t), ids, t.tasks.length, t.cases); if (dm) bd.collective = bd.collective.filter(function (b) { return b.id !== 'half' && b.id !== 'full'; }); var names = {}; t.people.forEach(function (p) { names[p.id] = p.name; });
    var got = bd.collective.filter(function (b) { return b.ok; }).length + bd.persons.filter(function (b) { return b.who.length; }).length, tot = bd.collective.length + bd.persons.length;
    h += '<div class="sec-t">Paliers (' + got + '/' + tot + ')</div><div class="badges">' + bd.collective.map(function (b) {
      return '<div class="badge' + (b.ok ? ' on' : '') + '"><span class="bi">' + ic(b.id === 'fair' ? 'Roue' : b.id === 'together' ? 'Groupe' : b.id === 'full' ? 'Couronne' : b.id === 'half' ? 'Calendrier' : 'Étoile', 26, b.ok ? '#fff' : '#9a9a9a') + '</span><b>' + esc(b.label) + '</b><small>' + (b.ok ? 'Débloqué' : esc(b.desc) + (b.goal > 1 ? ' (' + b.cur + '/' + b.goal + ')' : '')) + '</small></div>';
    }).join('') + bd.persons.map(function (b) {
      var on = b.who.length > 0;
      return '<div class="badge' + (on ? ' on' : '') + '"><span class="bi">' + ic(b.id === 'loyal' ? 'Cadeau' : 'Personne', 26, on ? '#fff' : '#9a9a9a') + '</span><b>' + esc(b.label) + '</b><small>' + (on ? b.who.map(function (id) { return esc(names[id] || '?'); }).join(', ') : esc(b.desc)) + '</small></div>';
    }).join('') + '</div><p class="note">Les paliers comptent les tours validés dans l\'appli. Ils ne certifient pas que les tâches ont été réellement faites.</p>';
    /* Détail des tours */
    h += '<div class="sec-t">Tours validés</div>';
    if (!n) h += '<p class="note">Rien pour l\'instant.</p>';
    h += '<ul class="list">' + t.history.slice().reverse().map(function (r) {
      var parts = Object.keys(r.assign).map(function (pid) {
        var nm = r.names[pid] || '?';
        return esc(nm) + ' : ' + r.assign[pid].map(function (s) { return s.type === 'rest' ? 'repos' : esc(slotInfo(t, r, Math.max(0, (r.slots || []).findIndex(function (x) { return x.type === s.type && x.task === s.task; }))).name); }).join(', ') + (r.absent.indexOf(pid) >= 0 ? ' (absent)' : '');
      });
      return '<li><span class="who"><b>' + caseLabel(t, r.n) + '</b> · ' + new Date(r.ts).toLocaleDateString('fr-FR') + '<small>' + parts.join(' · ') + '</small></span></li>';
    }).join('') + '</ul>';
    if (n && t.history[n - 1].n === Math.max.apply(null, Object.keys(t.opened).map(Number)) && (!isDates(t) || L.dayIndex(calStart(t), L.ymd(now())) === t.history[n - 1].n)) h += '<button class="fab sec" data-act="undo">Annuler le dernier tour</button>';
    $app.innerHTML = h;
  }

  /* ---- Export / import ---- */
  var BACKUP_KEY = 'akiletour.v1.backup';
  function copyText(v) { if (window.Android && Android.copy) Android.copy(v); else if (navigator.clipboard) navigator.clipboard.writeText(v); toast('Copié'); }
  function shareText(v) { if (window.Android && Android.share) Android.share(v); else if (navigator.share) navigator.share({ text: v }); }
  function getBackup() { try { return JSON.parse(localStorage.getItem(BACKUP_KEY)); } catch (e) { return null; } }
  /* ---- Pages d'explications et de confidentialité (le texte décrit le comportement réel de l'appli) ---- */
  function helpDialog() {
    dialog('Comment ça marche', '<div class="note" style="margin:0;line-height:1.45">' +
      '<p style="margin:0 0 8px"><b>Une roue</b> répartit des options entre des personnes, tour après tour : corvées, places dans un ordre (douches), surprises de l\'Avent, etc. Créez une roue, ajoutez les personnes et les options, choisissez le nombre de cases (30 par défaut).</p>' +
      '<p style="margin:0 0 8px"><b>Un tour</b> : ouvrez la prochaine case. La roue tourne, chaque option est attribuée à une personne. Les parts de la roue sont égales pour chaque option. Validez le tour pour l\'ajouter à l\'historique, ou fermez sans valider pour le refaire.</p>' +
      '<p style="margin:0 0 8px"><b>Absent</b> : touchez « Absent » à côté d\'un nom, la roue est relancée sans cette personne.</p>' +
      '<p style="margin:0 0 8px"><b>Deux modes</b> : « Ordre précis » garde un ordre fixe qui tourne (le départ est tiré au hasard). « Hasard équitable » change l\'ordre à chaque cycle, de façon que chacun fasse chaque option aussi souvent que les autres.</p>' +
      '<p style="margin:0 0 8px"><b>Équité avec les absences</b> : l\'appli compte, pour chaque personne et chaque option, ce qui a été fait par rapport aux occasions réelles (les tours où la personne était présente). Elle n\'ajoute pas de rattrapage punitif et ne change pas un ordre précis. Limite : sur peu de tours, un écart reste possible, et avec plus de personnes que d\'options ou l\'inverse, les parts de la roue restent égales par option mais pas forcément par personne.</p>' +
      '<p style="margin:0"><b>Exporter / importer</b> : en haut de l\'accueil. Vous choisissez les roues à exporter. « Complet » contient tout (noms, historique). « Modèle » n\'a pas d\'historique et propose d\'anonymiser les prénoms (« Personne 1 », « Personne 2 »…, case cochée par défaut). L\'import ajoute des roues sans effacer les vôtres, après une copie de sécurité que vous pouvez restaurer.</p></div>', [{ label: 'Fermer', cls: 'sec' }]);
  }
  function privacyDialog() {
    dialog('Confidentialité', '<div class="note" style="margin:0;line-height:1.45">' +
      '<p style="margin:0 0 8px"><b>Tout reste sur votre appareil.</b> Vos roues, prénoms, options et historiques sont enregistrés uniquement dans l\'appli, sur votre téléphone. L\'appli n\'a pas l\'autorisation d\'accéder à Internet : elle ne peut rien envoyer à un serveur.</p>' +
      '<p style="margin:0 0 8px"><b>Pas de compte, pas de publicité, pas de mesure d\'audience.</b> L\'appli ne demande aucune autorisation (ni contacts, ni photos, ni position).</p>' +
      '<p style="margin:0 0 8px"><b>Export</b> : c\'est du texte que vous copiez ou partagez vous-même, avec l\'appli de votre choix. Ce que vous envoyez est alors lisible par son destinataire. L\'option « Modèle » propose de remplacer les prénoms par « Personne 1 »… (case cochée par défaut, vous pouvez la décocher). Les noms des roues et des options et les textes que vous avez écrits ne sont jamais remplacés : relisez avant de partager. Le texte copié passe par le presse-papiers du téléphone.</p>' +
      '<p style="margin:0 0 8px"><b>Prénoms suggérés</b> : l\'appli garde sur l\'appareil la liste des prénoms déjà saisis, pour les proposer la fois suivante. Elle n\'est jamais exportée.</p>' +
      '<p style="margin:0 0 8px"><b>Copie de sécurité d\'import</b> : avant un import, l\'appli garde sur l\'appareil une copie de vos roues (la dernière seulement).</p>' +
      '<p style="margin:0"><b>Effacer vos données</b> : supprimer une roue dans ses réglages efface cette roue et son historique, mais pas la liste des prénoms suggérés ni la copie de sécurité d\'import. Pour tout effacer, désinstallez l\'appli ou videz son stockage dans les réglages Android. Les données de l\'appli ne sont pas incluses dans la sauvegarde automatique Android : si vous changez de téléphone, utilisez l\'export.</p></div>', [{ label: 'Fermer', cls: 'sec' }]);
  }
  function ioDialog() {
    var bk = getBackup(), has = bk && bk.state && Array.isArray(bk.state.tours);
    dialog('Exporter / importer', '<p class="note" style="margin:0 0 8px">Exportez vos roues pour les garder ou les partager, ou ajoutez des roues reçues. Importer n\'efface jamais vos roues actuelles.</p>' +
      (has ? '<p class="note" style="margin:0">Copie de sécurité du ' + esc(new Date(bk.ts).toLocaleString('fr-FR')) + ' : ' + bk.state.tours.length + ' roue(s).</p>' : ''), [
      { label: 'Fermer', cls: 'sec' },
      { label: 'Exporter des roues', keep: true, fn: exportDialog },
      { label: 'Importer des roues', keep: true, fn: importDialog }
    ].concat(has ? [{ label: 'Annuler le dernier import', cls: 'warn', keep: true, fn: function () {
      confirmBox('Revenir à vos roues d\'avant le dernier import ?', 'Revenir', function () { state = bk.state; ensureColors && state.tours.forEach(ensureColors); save(); go('home'); toast('Retour à la copie de sécurité'); });
    } }] : []));
  }
  function exportDialog() {
    var rows = state.tours.map(function (t, i) { return '<label class="chk"><input type="checkbox" data-ex="' + i + '" checked> ' + esc(t.name) + ' <small>(' + t.people.length + ' pers., ' + t.tasks.length + ' options)</small></label>'; }).join('');
    dialog('Exporter des roues', '<div class="sec-t">Roues à exporter</div>' + (rows || '<p class="note">Aucune roue.</p>') +
      '<div class="sec-t">Contenu</div><label class="chk"><input type="radio" name="exm" value="full" checked> Complet : avec historique et résultats</label>' +
      '<label class="chk"><input type="radio" name="exm" value="model"> Modèle : sans historique ni résultats</label>' +
      '<label class="chk"><input type="checkbox" id="ex-anon"> Anonymiser les prénoms (Personne 1, 2...)</label>' +
      '<p class="note" id="ex-warn" style="margin:6px 0">Seuls les prénoms des personnes sont remplacés. Les noms de roues et d\'options restent tels quels : relisez-les avant de partager.</p><p class="note" id="ex-none" style="margin:6px 0;color:#b71c1c" hidden>Aucune roue cochée.</p><textarea id="io" rows="6" readonly aria-label="Texte exporté"></textarea>', [
      { label: 'Retour', cls: 'sec', keep: true, fn: ioDialog },
      { label: 'Copier', keep: true, fn: function () { copyText(document.getElementById('io').value); } },
      { label: 'Partager', keep: true, fn: function () { shareText(document.getElementById('io').value); } }]);
    function upd() {
      var idx = [].slice.call($dlg.querySelectorAll('[data-ex]')).filter(function (e) { return e.checked; }).map(function (e) { return +e.getAttribute('data-ex'); });
      var model = $dlg.querySelector('[name=exm]:checked').value === 'model', anon = document.getElementById('ex-anon').checked;
      document.getElementById('io').value = idx.length ? JSON.stringify(L.buildExport(state, idx, { model: model, anon: anon })) : '';
      document.getElementById('ex-none').hidden = idx.length > 0;
    }
    $dlg.querySelectorAll('input').forEach(function (e) { e.onchange = upd; });
    $dlg.querySelectorAll('[name=exm]').forEach(function (e) { e.addEventListener('change', function () { if (e.value === 'model' && e.checked) document.getElementById('ex-anon').checked = true; upd(); }); });
    upd();
  }
  function importDialog() {
    dialog('Importer des roues', '<p class="note" style="margin:0 0 8px">Collez le texte reçu. Vous choisirez ensuite les roues à ajouter.</p><textarea id="io-in" rows="6" aria-label="Texte à importer"></textarea>', [
      { label: 'Retour', cls: 'sec', keep: true, fn: ioDialog },
      { label: 'Lire', keep: true, fn: function () {
        var d = L.parseImport(document.getElementById('io-in').value);
        if (!d || !d.tours.length) { toast('Sauvegarde non reconnue'); return; }
        importList(d);
      } }]);
  }
  function importList(d) {
    var rows = d.tours.map(function (t, i) {
      var n = Object.keys(t.opened || {}).length;
      return '<label class="chk"><input type="checkbox" data-im="' + i + '" checked> ' + esc(t.name) + ' <small>(' + t.people.length + ' pers., ' + t.tasks.length + ' options, ' + n + ' tour(s) joué(s)' + (t.cal ? ', calendrier par dates' : '') + ')</small></label>';
    }).join('');
    dialog('Roues trouvées', (d.model ? '<p class="note" style="margin:0 0 6px">Version modèle : sans historique.</p>' : '') + rows + '<p class="note" style="margin:8px 0 0">Elles sont ajoutées à vos roues. Rien n\'est effacé, et une copie de sécurité est faite avant.</p>', [
      { label: 'Retour', cls: 'sec', keep: true, fn: importDialog },
      { label: 'Ajouter ces roues', keep: true, fn: function () {
        var pick = [].slice.call($dlg.querySelectorAll('[data-im]')).filter(function (e) { return e.checked; }).map(function (e) { return d.tours[+e.getAttribute('data-im')]; });
        if (!pick.length) { toast('Aucune roue choisie'); return; }
        try { localStorage.setItem(BACKUP_KEY, JSON.stringify({ ts: Date.now(), state: state })); } catch (e) { toast('Copie de sécurité impossible : import annulé'); return; }
        var added = L.mergeImport(state, pick, uid);
        added.forEach(function (t) { ensureColors(t); mergeKnown(t); });
        save(); closeDlg(); go('home'); toast(added.length + ' roue(s) ajoutée(s)');
      } }]);
  }
  function toast(msg) { var d = document.createElement('div'); d.setAttribute('role', 'status'); d.style.cssText = 'position:fixed;bottom:30px;left:50%;transform:translateX(-50%);background:#004d52;color:#fff;padding:10px 16px;border-radius:20px;z-index:20'; d.textContent = msg; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 1800); }

  function render() {
    if (view.name === 'home') renderHome(); else if (!tour()) { view = { name: 'home' }; renderHome(); }
    else if (view.name === 'edit') renderEdit(); else if (view.name === 'cal') { if (!configured(tour())) { view = { name: 'edit', id: view.id }; renderEdit(); } else renderCal(); }
    else if (view.name === 'wheel') renderWheel(); else if (view.name === 'hist') renderHist();
    var th = view.id && tour() ? theme(tour()) : null; document.title = 'Akiletour?';
  }

  /* ---- Actions ---- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var a = el.getAttribute('data-act'), t = view.id ? tour() : null, i = +el.getAttribute('data-i');
    if (a === 'new') { var nt = newTour(); ensureColors(nt); state.tours.push(nt); save(); go('edit', nt.id); }
    else if (a === 'open') { var ot = state.tours.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0]; go(ot && !configured(ot) ? 'edit' : 'cal', el.getAttribute('data-id')); }
    else if (a === 'io') ioDialog();
    else if (a === 'help') helpDialog();
    else if (a === 'privacy') privacyDialog();
    else if (a === 'back') { if (view.name === 'edit' && t && configured(t)) go('cal', view.id); else go('home'); }
    else if (a === 'edit') go('edit', view.id);
    else if (a === 'cal') { if (view.name === 'edit' && (!t.people.length || !t.tasks.length)) { toast('Ajoutez des personnes et des options'); return; } go('cal', view.id); }
    else if (a === 'theme') { t.theme = i; t.tasks.forEach(function (k) { delete k.color; }); ensureColors(t); save(); renderEdit(); }
    else if (a === 'icon') { t.icon = el.getAttribute('data-n'); save(); renderEdit(); }
    else if (a === 'addp') { t.people.push({ id: uid(), name: 'Personne ' + (t.people.length + 1) }); ensureColors(t); save(); renderEdit(); }
    else if (a === 'sugg') { t.people.push({ id: uid(), name: el.getAttribute('data-n') }); ensureColors(t); save(); renderEdit(); }
    else if (a === 'forget') { var nn = el.getAttribute('data-n'); state.known = state.known.filter(function (x) { return x !== nn; }); save(); renderEdit(); }
    else if (a === 'delp') { if (t.people.length > 1) { t.people.splice(i, 1); t.plan = null; save(); renderEdit(); } else toast('Il faut au moins une personne'); }
    else if (a === 'addk') { t.tasks.push({ id: uid(), name: 'Option ' + (t.tasks.length + 1), icon: 'Étoile' }); ensureColors(t); save(); renderEdit(); }
    else if (a === 'delk') { if (t.tasks.length > 1) { confirmBox('Retirer cette option ? Les cases déjà ouvertes gardent leur résultat.', 'Retirer', function () { t.tasks.splice(i, 1); t.plan = null; save(); renderEdit(); }); } else toast('Il faut au moins une option'); }
    else if (a === 'ikon') {
      dialog('Icône de l\'option', '<div class="icons" style="margin:0">' + Object.keys(ICONS).map(function (n) { return '<button data-pick="' + esc(n) + '" aria-label="' + esc(n) + '">' + ic(n, 24, '#004d52') + '</button>'; }).join('') + '</div>', [{ label: 'Fermer', cls: 'sec' }]);
      $dlg.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { t.tasks[i].icon = b.getAttribute('data-pick'); save(); closeDlg(); renderEdit(); }; });
    }
    else if (a === 'deltour') confirmBox('Supprimer cette roue et son historique ?', 'Supprimer', function () { state.tours = state.tours.filter(function (x) { return x.id !== t.id; }); save(); go('home'); });
    else if (a === 'mprev' || a === 'mnext') { var mm = view.m.m + (a === 'mnext' ? 1 : -1); view.m = { y: view.m.y + Math.floor(mm / 12), m: ((mm % 12) + 12) % 12 }; renderCal(); }
    else if (a === 'mtoday') { view.m = null; renderCal(); }
    else if (a === 'dcase') {
      var day = el.getAttribute('data-d'), di = L.dayIndex(calStart(t), day), td = L.ymd(now());
      if (di >= 0 && t.opened[di]) { view = { name: 'wheel', id: t.id, n: di }; render(); }
      else if (day === td && di >= 0) { if (!t.people.length || !t.tasks.length) { toast('Ajoutez des personnes et des options'); return; } drawNext(t, di); view = { name: 'wheel', id: t.id, n: di, anim: 'open' }; render(); }
      else if (day > td) toast('Cette case s\'ouvrira le jour même');
      else toast('Ce jour est passé : sa case reste fermée');
    }
    else if (a === 'case') {
      var next = Object.keys(t.opened).length;
      if (t.opened[i]) { view = { name: 'wheel', id: t.id, n: i }; render(); }
      else if (i === next) { if (!t.people.length || !t.tasks.length) { toast('Ajoutez des personnes et des options'); return; } drawNext(t); view = { name: 'wheel', id: t.id, n: i, anim: 'open' }; render(); }
      else toast('Ouvrez d\'abord la case ' + (next + 1));
    }
    else if (a === 'abs') { var r = t.opened[view.n], p = el.getAttribute('data-p'), k = r.absent.indexOf(p); if (k >= 0) r.absent.splice(k, 1); else r.absent.push(p); redraw(t, r); save(); view.anim = 'respin'; renderWheel(); }
    else if (a === 'valid') {
      var rr = t.opened[view.n]; rr.validated = true;
      t.history.push(rr); save(); go('cal', t.id); toast('Tour validé');
    }
    else if (a === 'hist') go('hist', t.id);
    else if (a === 'undo') confirmBox('Annuler le dernier tour ? La case se referme et le tirage revient en arrière.', 'Annuler le tour', function () {
      var n = Math.max.apply(null, Object.keys(t.opened).map(Number)), r = t.opened[n];
      t.plan = r.planBefore; if (t.plan && t.mode === 'ordre' && t.plan.order.length === t.people.length) t.plan.order = t.people.map(function (p) { return p.id; }); delete t.opened[n]; t.history = t.history.filter(function (x) { return x.n !== n; }); save(); renderHist();
    });
    else if (a === 'restart') confirmBox('Recommencer le calendrier ? Les cases se referment, l\'historique est gardé.', 'Recommencer', function () { t.opened = {}; save(); renderCal(); });
  });

  /* Clavier : Android nous donne la hauteur du clavier, la page réserve la place sans redimensionner la WebView. */
  window.__kb = function (h) {
    document.documentElement.style.setProperty('--kb', h + 'px');
    if (h > 0) keepVisible();
  };
  function keepVisible() {
    var el = document.activeElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) setTimeout(function () { el.scrollIntoView({ block: 'center', behavior: 'auto' }); }, 60);
  }
  document.addEventListener('focusin', function () { if (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb')) > 0) keepVisible(); });

  load(); render();
  window.__ak = { state: function () { return state; }, view: function () { return view; } };
})();
