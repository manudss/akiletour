// Essai du prototype de synchro sur l'émulateur Firebase (Auth + Firestore), via l'API REST.
// Mode réel : REEL_PROJET, REEL_CLE et REEL_CODE (variables d'environnement) visent un vrai projet Firebase.
const REEL = !!process.env.REEL_PROJET;
const P = REEL ? process.env.REEL_PROJET : 'demo-akiletour';
const FS = REEL ? `https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents` : `http://127.0.0.1:18080/v1/projects/${P}/databases/(default)/documents`;
const AUTH = REEL ? `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${process.env.REEL_CLE}` : `http://127.0.0.1:19099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`;
const DOC = (path) => `projects/${P}/databases/(default)/documents/${path}`;
let ok = 0, ko = 0;
const t = (nom, cond, detail = '') => { if (cond) { ok++; console.log('ok: ' + nom); } else { ko++; console.log('ECHEC: ' + nom + ' ' + detail); } };
const v = (x) => typeof x === 'string' ? { stringValue: x } : typeof x === 'boolean' ? { booleanValue: x } : x instanceof Date ? { timestampValue: x.toISOString() } : { integerValue: String(x) };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, v(x)]));
async function anon() {
  const r = await (await fetch(AUTH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) })).json();
  return { uid: r.localId, tok: r.idToken };
}
async function commit(tok, writes) {
  const r = await fetch(`${FS}:commit`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ writes }) });
  return { s: r.status, j: await r.json() };
}
const set = (path, o, pre) => ({ update: { name: DOC(path), fields: fields(o) }, ...(pre ? { currentDocument: pre } : {}) });
const upd = (path, o, mask, pre) => ({ update: { name: DOC(path), fields: fields(o) }, updateMask: { fieldPaths: mask }, ...(pre ? { currentDocument: pre } : {}) });
const del = (path) => ({ delete: DOC(path) });
async function get(tok, path) { const r = await fetch(`${FS}/${path}`, { headers: { authorization: 'Bearer ' + tok } }); return { s: r.status, j: await r.json() }; }
async function list(tok, path) { const r = await fetch(`${FS}/${path}`, { headers: { authorization: 'Bearer ' + tok } }); return { s: r.status, j: await r.json() }; }
const code = (r) => r.j?.error?.status || r.j?.error?.code || '';

const A = await anon(), B = await anon(), C = await anon(), D = await anon();
const future = new Date(Date.now() + 3 * 86400e3), past = new Date(Date.now() - 86400e3);

// 1. Amorçage (code d'installation dans les règles, document amorce écrit par le client mais illisible)
const SECRET = REEL ? process.env.REEL_CODE : 'REMPLACER_PAR_LE_CODE_D_INSTALLATION';
const boot = (u, nom, code, g = 'g1') => commit(u.tok, [set('installation/amorce', { code }, { exists: false }), set(`groupes/${g}`, { nom, organisateur: u.uid }, { exists: false }), set(`groupes/${g}/membres/${u.uid}`, { nom, role: 'organisateur', code: '-' }, { exists: false })]);
let r = await boot(B, 'Pirate', 'MAUVAIS');
t('amorçage : refusé avec un mauvais code', r.s !== 200);
r = await commit(B.tok, [set('groupes/g1', { nom: 'Pirate', organisateur: B.uid }, { exists: false }), set(`groupes/g1/membres/${B.uid}`, { nom: 'Pirate', role: 'organisateur', code: '-' }, { exists: false })]);
t('amorçage : refusé sans document d\'installation', r.s !== 200);
r = await boot(A, 'Famille', SECRET);
t('amorçage : groupe et organisateur créés avec le bon code', r.s === 200, JSON.stringify(r.j).slice(0, 300));
r = await boot(B, 'Pirate', SECRET, 'g2');
t('amorçage : second groupe avec le même code refusé (code à usage unique)', r.s !== 200);
r = await get(A.tok, 'installation/amorce');
t('le code d\'installation n\'est lisible par aucun client (pas même l\'organisateur)', r.s === 403);
r = await get(A.tok, 'groupes/g1');
t('le document du groupe ne contient pas le code', r.s === 200 && !JSON.stringify(r.j).includes(SECRET));

// 2. Invitations
r = await commit(A.tok, [set('groupes/g1/invitations/INV1', { utilise: false, expire: future, par: A.uid }), set('groupes/g1/invitations/INV2', { utilise: false, expire: past, par: A.uid }), set('groupes/g1/invitations/INV3', { utilise: false, expire: future, par: A.uid })]);
t('l\'organisateur crée 3 invitations (une expirée)', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await commit(B.tok, [set('groupes/g1/invitations/INV9', { utilise: false, expire: future })]);
t('un non-membre ne peut pas créer d\'invitation', r.s !== 200);
const join = (u, c, nom) => commit(u.tok, [set(`groupes/g1/membres/${u.uid}`, { nom, role: 'membre', code: c }, { exists: false }), upd(`groupes/g1/invitations/${c}`, { utilise: true, utilisePar: u.uid }, ['utilise', 'utilisePar'], { exists: true })]);
// concurrence : B et C avec le même code en parallèle
const [rb, rc] = await Promise.all([join(B, 'INV1', 'Bob'), join(C, 'INV1', 'Chloé')]);
t('même invitation utilisée en parallèle : un seul succès', (rb.s === 200) !== (rc.s === 200), `B=${rb.s} C=${rc.s}`);
const gagnant = rb.s === 200 ? B : C, perdant = rb.s === 200 ? C : B;
r = await join(perdant, 'INV1', 'Retard');
t('invitation déjà utilisée : refusée ensuite', r.s !== 200);
r = await join(D, 'INV2', 'Dan');
t('invitation expirée : refusée', r.s !== 200);
r = await commit(D.tok, [set(`groupes/g1/membres/${D.uid}`, { nom: 'Dan', role: 'membre', code: 'INV3' }, { exists: false })]);
t('inscription sans marquer l\'invitation utilisée : refusée', r.s !== 200);
r = await commit(D.tok, [set(`groupes/g1/membres/${D.uid}`, { nom: 'Dan', role: 'organisateur', code: 'INV3' }, { exists: false }), upd('groupes/g1/invitations/INV3', { utilise: true, utilisePar: D.uid }, ['utilise', 'utilisePar'], { exists: true })]);
t('s\'inscrire directement comme organisateur : refusé', r.s !== 200);
r = await join(D, 'INV3', 'Dan');
t('invitation valide : inscription acceptée', r.s === 200, JSON.stringify(r.j).slice(0, 200));

// 3. Roues créées et partagées entre membres, sans l'organisateur
const roue = (u, id, extra = []) => commit(u.tok, [set(`groupes/g1/roues/${id}`, { nom: 'Roue ' + id, proprietaire: u.uid }, { exists: false }), set(`groupes/g1/roues/${id}/acces/${u.uid}`, { ok: true }, { exists: false }), ...extra]);
r = await roue(perdant, 'rX');
t('un non-membre ne peut pas créer de roue', r.s !== 200);
r = await roue(gagnant, 'r1');
t('un membre (non organisateur) crée une roue dont il est propriétaire', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await commit(gagnant.tok, [set('groupes/g1/roues/r9', { nom: 'sans accès propre', proprietaire: gagnant.uid }, { exists: false })]);
t('création d\'une roue sans son propre accès dans la même écriture : refusée', r.s !== 200);
r = await commit(D.tok, [set('groupes/g1/roues/r8', { nom: 'faux proprio', proprietaire: gagnant.uid }, { exists: false }), set(`groupes/g1/roues/r8/acces/${D.uid}`, { ok: true }, { exists: false })]);
t('désigner un autre membre comme propriétaire : refusé', r.s !== 200);
r = await get(A.tok, 'groupes/g1/roues/r1');
t('l\'organisateur n\'a AUCUN accès implicite à la roue d\'un membre', r.s === 403, r.s);
r = await get(D.tok, 'groupes/g1/roues/r1');
t('membre sans accès : lecture refusée', r.s === 403);
r = await commit(D.tok, [set(`groupes/g1/roues/r1/acces/${D.uid}`, { ok: true })]);
t('un membre ne peut pas se donner accès', r.s !== 200);
r = await commit(gagnant.tok, [set(`groupes/g1/roues/r1/acces/${D.uid}`, { ok: true })]);
t('le propriétaire partage la roue avec un autre membre', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await get(D.tok, 'groupes/g1/roues/r1');
t('après partage : roue lisible par ce membre', r.s === 200);
r = await commit(gagnant.tok, [set(`groupes/g1/roues/r1/acces/${perdant.uid}`, { ok: true })]);
t('partager avec quelqu\'un qui n\'est pas membre du groupe : refusé', r.s !== 200);
r = await commit(D.tok, [set(`groupes/g1/roues/r1/acces/${A.uid}`, { ok: true })]);
t('un simple accès ne permet pas de repartager (seul le propriétaire)', r.s !== 200);
r = await roue(D, 'r2', [set(`groupes/g1/roues/r2/acces/${gagnant.uid}`, { ok: true })]);
t('un autre membre crée sa roue et la partage dès la création', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await get(gagnant.tok, 'groupes/g1/roues/r2');
t('partage entre membres sans l\'organisateur : lisible', r.s === 200);
r = await get(A.tok, 'groupes/g1/roues/r2');
t('l\'organisateur ne la voit pas via l\'application', r.s === 403);
r = await get(gagnant.tok, 'groupes/g1');
t('membre : voit le groupe', r.s === 200);
// invitation créée par un simple membre
r = await commit(gagnant.tok, [set('groupes/g1/invitations/INV5', { utilise: false, expire: future, par: gagnant.uid })]);
t('un simple membre crée une invitation', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await commit(gagnant.tok, [set('groupes/g1/invitations/INV6', { utilise: false, expire: future, par: A.uid })]);
t('une invitation au nom d\'un autre : refusée', r.s !== 200);

// 4. Tours : création unique
const tour = (u, n, qui) => commit(u.tok, [set(`groupes/g1/roues/r1/tours/${n}`, { numero: n, options: qui, auteur: u.uid }, { exists: false })]);
const [t1, t2] = await Promise.all([tour(gagnant, 5, 'Bob fait A'), tour(D, 5, 'Dan fait A')]);
t('deux validations simultanées du tour 5 : un seul résultat accepté', (t1.s === 200) !== (t2.s === 200), `${t1.s} ${t2.s}`);
const perdantTour = t1.s === 200 ? D : gagnant;
console.log('   code du refus pour le perdant :', code(t1.s === 200 ? t2 : t1));
r = await get(perdantTour.tok, 'groupes/g1/roues/r1/tours/5');
t('le perdant relit le résultat accepté', r.s === 200 && !!r.j.fields?.options);
r = await commit(D.tok, [upd('groupes/g1/roues/r1/tours/5', { options: 'écrasé' }, ['options'])]);
t('un membre non propriétaire ne peut pas modifier un tour existant (pas d\'écrasement)', r.s !== 200);
r = await commit(D.tok, [del('groupes/g1/roues/r1/tours/5')]);
t('un membre non propriétaire ne peut pas supprimer un tour', r.s !== 200);
r = await commit(A.tok, [upd('groupes/g1/roues/r1/tours/5', { options: 'corrigé' }, ['options'])]);
t('l\'organisateur du groupe ne peut pas corriger un tour de roue qui n\'est pas la sienne', r.s !== 200);
r = await commit(gagnant.tok, [upd('groupes/g1/roues/r1/tours/5', { options: 'corrigé' }, ['options'])]);
t('le propriétaire de la roue peut corriger un tour', r.s === 200);
r = await tour(gagnant, 6, 'x'); // création sans précondition conflictuelle
t('tour suivant créé normalement', r.s === 200);
r = await commit(gagnant.tok, [set('groupes/g1/roues/r1/tours/7', { numero: 7, options: 'x', auteur: D.uid }, { exists: false })]);
t('un membre ne peut pas signer au nom d\'un autre', r.s !== 200);

// 5. Réseau coupé : deux écritures tardives du même tour (rejeu)
r = await tour(D, 6, 'Dan rejoue tardivement');
t('rejeu tardif du tour 6 : refusé (déjà existant), l\'appli doit adopter le document accepté', r.s !== 200);

// 6. Interrogation incrémentale (cadence)
r = await fetch(`${FS}/groupes/g1/roues/r1:runQuery`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + gagnant.tok }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'tours' }], where: { fieldFilter: { field: { fieldPath: 'numero' }, op: 'GREATER_THAN', value: { integerValue: '5' } } } } }) });
const q = await r.json();
t('requête « tours après le n°5 » acceptée par les règles', r.status === 200 && q.some(x => x.document), JSON.stringify(q).slice(0, 150));

// 7. Révocation
r = await commit(A.tok, [del(`groupes/g1/membres/${gagnant.uid}`)]);
t('organisateur révoque un membre', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await get(gagnant.tok, 'groupes/g1/roues/r1/tours/5');
t('après révocation : lecture refusée', r.s === 403);
r = await tour(gagnant, 8, 'x');
t('après révocation : écriture refusée', r.s !== 200);
r = await commit(A.tok, [del(`groupes/g1/membres/${A.uid}`)]);
t('l\'organisateur ne peut pas se supprimer lui-même', r.s !== 200);

// 8. Sondes du test de santé (refus attendus)
r = await commit(perdant.tok, [set('groupes/g1/roues/rX', { nom: 'x' })]);
t('sonde : écriture interdite refusée', r.s !== 200);
console.log(`\n${ok} ok, ${ko} échec`);
console.log(ko === 0 ? 'ESSAI EMULATEUR OK' : 'ESSAI EMULATEUR : ECHEC');
