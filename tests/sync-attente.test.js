/* Régression : le marqueur d'attente doit être posé et levé dans opened[n] ET dans
   l'entrée d'historique, y compris après un aller-retour de persistance JSON qui
   les transforme en objets DISTINCTS (défaut trouvé par le banc e2e, nuit du
   30/11/2026 : marqueur visible levé, historique marqué à vie). */
const test = require('node:test');
const assert = require('node:assert');

/* Cadre minimal : window + localStorage mémoire + appli factice. */
const memo = {};
global.localStorage = {
  getItem: k => (k in memo ? memo[k] : null),
  setItem: (k, v) => { memo[k] = String(v); },
  removeItem: k => { delete memo[k]; },
};
let sauvegardes = 0;
const etat = { tours: [] };
global.window = {
  __akApp: {
    getState: () => etat,
    save: () => { sauvegardes++; },
    render: () => { },
    go: () => { },
    toast: () => { },
  },
};

/* Synchro active avec un groupe, avant le chargement du module. */
memo['akiletour.sync.v1'] = JSON.stringify({ actif: true, groupe: { id: 'g1' }, moi: { uid: 'uidB' }, membresCache: [{ uid: 'uidB', nom: 'Bob' }] });
require('../app/src/main/assets/sync.js');

function res(n) {
  return { n, absent: [], validated: true, ts: 1000 + n, order: ['p1'], shift: 0, names: { p1: 'Bob' },
    pcolors: {}, tcolors: [], planBefore: null, assign: { p1: [{ type: 'rest' }] },
    slots: [{ type: 'rest' }], slotPerson: ['p1'], syncSource: true, auteur: 'uidB' };
}
function roue() {
  const r2 = res(2); r2.syncAttente = true;
  const t = { id: 't1', name: 'Taches', sync: { roue: 'r1', proprietaire: false }, opened: { 2: r2 }, history: [res(0), res(1), r2] };
  etat.tours = [t];
  return t;
}
function evt(att) {
  return { type: 'tours', roue: 'r1', tours: [{ numero: '2', auteur: 'uidB', enAttente: att, options: { res: res(2) } }] };
}

test('confirmation après persistance JSON : attente levée dans opened ET history, sauvegardé', () => {
  sauvegardes = 0;
  const t = roue();
  /* Aller-retour de persistance : opened[2] et history[2] deviennent deux objets distincts. */
  const relu = JSON.parse(JSON.stringify(t));
  etat.tours = [relu];
  assert.notStrictEqual(relu.opened['2'], relu.history[2], 'le test exige deux objets distincts');
  assert.strictEqual(relu.opened['2'].syncAttente, true);
  assert.strictEqual(relu.history[2].syncAttente, true);

  window.__syncEvt(evt(false)); // echo confirmé par le serveur (métadonnée seule)

  assert.strictEqual(relu.opened['2'].syncAttente, undefined, 'marqueur levé dans opened');
  assert.strictEqual(relu.history[2].syncAttente, undefined, 'marqueur levé dans history');
  assert.ok(sauvegardes > 0, 'la levée est persistée');
  /* Autre entrée inchangée. */
  assert.deepStrictEqual(relu.history[0], res(0));
  assert.deepStrictEqual(relu.history[1], res(1));
});

test('pose du drapeau après persistance JSON : posé dans opened ET history', () => {
  const t = roue();
  delete t.opened['2'].syncAttente; delete t.history[2].syncAttente;
  const relu = JSON.parse(JSON.stringify(t));
  etat.tours = [relu];

  window.__syncEvt(evt(true)); // écho en attente

  assert.strictEqual(relu.opened['2'].syncAttente, true, 'marqueur posé dans opened');
  assert.strictEqual(relu.history[2].syncAttente, true, 'marqueur posé dans history');
});

test('objet partagé sans rechargement : la levée reste effective', () => {
  const t = roue();
  assert.strictEqual(t.opened['2'], t.history[2]);
  window.__syncEvt(evt(false));
  assert.strictEqual(t.history[2].syncAttente, undefined);
  assert.strictEqual(t.opened['2'].syncAttente, undefined);
});
