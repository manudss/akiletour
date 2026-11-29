/* Tests de la comparaison métier : l'ordre des clés seul ne fait pas diverger deux états,
   mais une valeur, un type ou l'ordre d'un tableau différents, si. */
const { test } = require('node:test');
const assert = require('node:assert');
const { canon } = require('./canonique.js');

test("ordre des clés seul différent : égalité", () => {
  const a = '{"n":0,"ts":1,"v":true}';
  const b = '{"v":true,"ts":1,"n":0}';
  assert.strictEqual(canon(a), canon(b));
});

test("ordre des clés différent dans un tableau d'objets : égalité, ordre du tableau préservé", () => {
  const a = '[{"n":0,"palV":2},{"n":1,"palV":3}]';
  const b = '[{"palV":2,"n":0},{"palV":3,"n":1}]';
  assert.strictEqual(canon(a), canon(b));
});

test("ordre des clés différent en profondeur : égalité", () => {
  const a = '{"t":{"a":1,"b":{"x":1,"y":2}}}';
  const b = '{"t":{"b":{"y":2,"x":1},"a":1}}';
  assert.strictEqual(canon(a), canon(b));
});

test("valeur différente : divergence", () => {
  const a = '{"n":0,"palV":2}';
  const b = '{"n":0,"palV":3}';
  assert.notStrictEqual(canon(a), canon(b));
});

test("type différent (nombre vs chaîne) : divergence", () => {
  const a = '{"n":0}';
  const b = '{"n":"0"}';
  assert.notStrictEqual(canon(a), canon(b));
});

test("ordre des tableaux différent : divergence", () => {
  const a = '[{"n":0},{"n":1}]';
  const b = '[{"n":1},{"n":0}]';
  assert.notStrictEqual(canon(a), canon(b));
});

test("nombre de tours différent : divergence", () => {
  const a = '[{"n":0,"palV":2},{"n":0,"palV":3}]';
  const b = '[{"n":0,"palV":2}]';
  assert.notStrictEqual(canon(a), canon(b));
});
