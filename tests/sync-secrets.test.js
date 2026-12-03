/* Non-regression ciblee sur les secrets et la configuration de la synchro.
   Couvre les deux bogues trouves par le parcours e2e :
   - codeAleatoire : alphabet de 31 symboles avec tirage masque a 32 -> codes contenant « undefined » ;
     exige desormais une source cryptographique et refuse explicitement sans elle (pas de repli Math.random).
   - lireConfig : alternation non groupee -> collage « trois valeurs » toujours refuse. */
const test = require('node:test');
const assert = require('node:assert');

function charger(avecCrypto) {
  const p = require.resolve('../app/src/main/assets/sync.js');
  delete require.cache[p];
  global.window = {
    crypto: avecCrypto ? require('crypto').webcrypto : undefined
  };
  global.crypto = global.window.crypto;
  const mem = {};
  global.localStorage = {
    getItem: k => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: k => { delete mem[k]; }
  };
  require(p);
  return global.window.AkSync;
}

test('codeAleatoire : 2000 codes, longueur exacte, alphabet strict, unicite', () => {
  const S = charger(true);
  const vu = new Set();
  for (let i = 0; i < 2000; i++) {
    const c = S.codeAleatoire(20);
    assert.strictEqual(c.length, 20, 'longueur');
    assert.match(c, /^[a-z2-9]{20}$/, 'alphabet (pas de « undefined », pas de symbole hors alphabet)');
    vu.add(c);
  }
  assert.strictEqual(vu.size, 2000, 'unicite sur 2000 tirages');
});

test('codeAleatoire : refus explicite sans source cryptographique (aucun repli faible)', () => {
  const S = charger(false);
  assert.throws(() => S.codeAleatoire(20), /crypto/, 'doit lever une erreur claire');
  // Aucun code produit, meme partiel
  assert.throws(() => S.codeAleatoire(1));
});

test('codeAleatoire : utilise bien la source cryptographique (tirages non degeneres)', () => {
  const S = charger(true);
  const positions = Array.from({ length: 20 }, () => new Set());
  for (let i = 0; i < 500; i++) S.codeAleatoire(20).split('').forEach((ch, i) => positions[i].add(ch));
  positions.forEach((ens, i) => assert.ok(ens.size > 20, 'position ' + i + ' insuffisamment variee (' + ens.size + ')'));
});

test('lireConfig : collage « trois valeurs » accepte (espace, deux-points, retours ligne)', () => {
  const S = charger(true);
  for (const t of [
    'projectId=demo-akiletour apiKey=fake appId=1:1:android:demo',
    'projectId = demo-akiletour\napiKey: fake\nappId = 1:1:android:demo',
    'apiKey=fake\nappId=1:1:android:demo\nprojectId=demo-akiletour'
  ]) {
    const c = S.lireConfig(t);
    assert.ok(c, 'parse : ' + JSON.stringify(t));
    assert.strictEqual(c.projectId, 'demo-akiletour');
    assert.strictEqual(c.apiKey, 'fake');
    assert.strictEqual(c.appId, '1:1:android:demo');
  }
});

test('lireConfig : trois lignes nues (sans nom) acceptées, ordre libre', () => {
  const S = charger(true);
  const c = S.lireConfig('AIzaSyFakeCle\n1:234:android:abcdef0123\ndemo-akiletour');
  assert.ok(c, 'trois lignes nues');
  assert.strictEqual(c.apiKey, 'AIzaSyFakeCle');
  assert.strictEqual(c.appId, '1:234:android:abcdef0123');
  assert.strictEqual(c.projectId, 'demo-akiletour');
  const d = S.lireConfig('demo-akiletour\n1:234:android:abcdef0123\nAIzaSyFakeCle');
  assert.ok(d, 'ordre libre');
  assert.strictEqual(d.projectId, 'demo-akiletour');
  assert.strictEqual(S.lireConfig('valeur1\nvaleur2\nvaleur3'), null, 'trois lignes sans forme reconnue refusées');
});

test('lireConfig : JSON direct et google-services.json acceptes, rebut refuse', () => {
  const S = charger(true);
  assert.ok(S.lireConfig('{"apiKey":"fake","appId":"1:1:android:demo","projectId":"demo-akiletour"}'));
  const gs = S.lireConfig('{"project_info":{"project_id":"demo-akiletour"},"client":[{"api_key":[{"current_key":"fake"}],"client_info":{"mobilesdk_app_id":"1:1:android:demo"}}]}');
  assert.ok(gs && gs.projectId === 'demo-akiletour');
  assert.strictEqual(S.lireConfig('nimporte quoi'), null);
  assert.strictEqual(S.lireConfig(''), null);
});

test('lireConfig : projet demo-* bascule sur l\'emulateur local, projet reel non', () => {
  const S = charger(true);
  const demo = S.lireConfig('projectId=demo-x apiKey=k appId=a');
  assert.strictEqual(demo.emulateur, '10.0.2.2');
  const reel = S.lireConfig('projectId=mon-projet apiKey=k appId=a');
  assert.ok(!reel.emulateur, 'un vrai projet ne doit jamais etre redirige vers l\'emulateur');
});

test('invitation : aller-retour texteInvitation -> lireInvitation, code intact', () => {
  const mem = {};
  global.window = { crypto: require('crypto').webcrypto };
  global.crypto = global.window.crypto;
  global.localStorage = {
    getItem: k => (k === 'akiletour.sync.v1' ? JSON.stringify({
      actif: true,
      groupe: { id: 'gtest', nom: 'Famille' },
      config: { apiKey: 'fake', appId: '1:1:android:demo', projectId: 'demo-akiletour' }
    }) : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: k => { delete mem[k]; }
  };
  const p = require.resolve('../app/src/main/assets/sync.js');
  delete require.cache[p];
  require(p);
  const S = global.window.AkSync;
  const code = S.codeAleatoire(20);
  const txt = S.texteInvitation(code);
  const inv = S.lireInvitation(txt);
  assert.ok(inv, 'le texte produit doit se relire');
  assert.strictEqual(inv.code, code, 'le code survit au transport texte');
  assert.strictEqual(inv.gid, 'gtest');
  assert.strictEqual(inv.config.projectId, 'demo-akiletour');
  assert.strictEqual(S.lireInvitation('message sans bloc'), null);
});

test('reglesTexte : code d\'installation injecte, 20 caracteres, marqueur absent', () => {
  const S = charger(true);
  const code = S.codeAleatoire(20);
  const r = S.reglesTexte(code);
  const m = r.match(/code == '([^']+)'/);
  assert.ok(m, 'la regle d\'installation contient le code');
  assert.strictEqual(m[1], code);
  assert.strictEqual(m[1].length, 20);
  assert.ok(!r.includes('__CODE_INSTALLATION__'), 'plus aucun marqueur');
  assert.ok(r.startsWith('rules_version'));
});
