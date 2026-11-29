// Essai des règles canoniques sync/firestore.rules sur l'émulateur Firebase (Auth + Firestore), via l'API REST.
// Lanceur CI : firebase emulators:exec avec sync/firebase.ci.json. Succès = ligne finale OK et zéro ECHEC.
const P = 'demo-akiletour';
const FS = `http://127.0.0.1:18080/v1/projects/${P}/databases/(default)/documents`;
const AUTH = `http://127.0.0.1:19099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`;
const DOC = (path) => `projects/${P}/databases/(default)/documents/${path}`;
let ok = 0, ko = 0;
const t = (nom, cond, detail = '') => { if (cond) { ok++; console.log('ok: ' + nom); } else { ko++; console.log('ECHEC: ' + nom + ' ' + detail); } };
const v = (x) => typeof x === 'string' ? { stringValue: x } : typeof x === 'boolean' ? { booleanValue: x } : x instanceof Date ? { timestampValue: x.toISOString() } : x && typeof x === 'object' && !Array.isArray(x) ? { mapValue: { fields: fields(x) } } : Array.isArray(x) ? { arrayValue: { values: x.map(v) } } : { integerValue: String(x) };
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
async function get(tok, path) { const r = await fetch(`${FS}/${path}`, { headers: { authorization: 'Bearer ' + tok } }); return { s: r.status, j: await r.json().catch(() => ({})) }; }
async function getSansAuth(path) { const r = await fetch(`${FS}/${path}`); return { s: r.status }; }

const A = await anon(), B = await anon(), C = await anon(), D = await anon();
const future = new Date(Date.now() + 3 * 86400e3), past = new Date(Date.now() - 86400e3);
const SECRET = '__CODE_INSTALLATION__';

// 1. Fiche de santé personnelle
let r = await commit(A.tok, [set(`sante/${A.uid}`, { ok: true, ts: 1 })]);
t('santé : écriture de sa propre fiche acceptée', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await get(A.tok, `sante/${A.uid}`);
t('santé : relecture de sa fiche', r.s === 200 && r.j.fields && r.j.fields.ok.booleanValue === true);
r = await commit(B.tok, [set(`sante/${A.uid}`, { ok: true })]);
t('santé : écriture de la fiche d\'un autre refusée', r.s !== 200);
r = await getSansAuth(`sante/${A.uid}`);
t('santé : lecture sans connexion refusée', r.s === 403 || r.s === 401, String(r.s));

// 2. Amorçage
const boot = (u, nom, code, g = 'g1') => commit(u.tok, [set('installation/amorce', { code }, { exists: false }), set(`groupes/${g}`, { nom, organisateur: u.uid }, { exists: false }), set(`groupes/${g}/membres/${u.uid}`, { nom, role: 'organisateur', code: '-' }, { exists: false })]);
r = await boot(B, 'Pirate', 'MAUVAIS');
t('amorçage : refusé avec un mauvais code', r.s !== 200);
r = await commit(B.tok, [set('groupes/g1', { nom: 'Pirate', organisateur: B.uid }, { exists: false }), set(`groupes/g1/membres/${B.uid}`, { nom: 'Pirate', role: 'organisateur', code: '-' }, { exists: false })]);
t('amorçage : refusé sans document d\'installation', r.s !== 200);
r = await boot(A, 'Famille', SECRET);
t('amorçage : groupe et organisateur créés avec le bon code', r.s === 200, JSON.stringify(r.j).slice(0, 300));
r = await boot(B, 'Pirate', SECRET, 'g2');
t('amorçage : second groupe refusé (code à usage unique)', r.s !== 200);
r = await get(A.tok, 'installation/amorce');
t('le code d\'installation n\'est lisible par aucun client', r.s === 403, String(r.s));
r = await get(A.tok, 'groupes/g1');
t('le document du groupe ne contient pas le code', r.s === 200 && !JSON.stringify(r.j).includes(SECRET));

// 3. Invitations
r = await commit(A.tok, [set('groupes/g1/invitations/INV1', { utilise: false, expire: future, par: A.uid }), set('groupes/g1/invitations/INV2', { utilise: false, expire: past, par: A.uid }), set('groupes/g1/invitations/INV3', { utilise: false, expire: future, par: A.uid })]);
t('l\'organisateur crée 3 invitations (une expirée)', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await commit(B.tok, [set('groupes/g1/invitations/INV9', { utilise: false, expire: future, par: B.uid })]);
t('un non-membre ne peut pas créer d\'invitation', r.s !== 200);
const join = (u, c, nom) => commit(u.tok, [set(`groupes/g1/membres/${u.uid}`, { nom, role: 'membre', code: c }, { exists: false }), upd(`groupes/g1/invitations/${c}`, { utilise: true, utilisePar: u.uid }, ['utilise', 'utilisePar'], { exists: true })]);
const [rb, rc] = await Promise.all([join(B, 'INV1', 'Bob'), join(C, 'INV1', 'Chloé')]);
t('même invitation utilisée en parallèle : un seul succès', (rb.s === 200) !== (rc.s === 200), `B=${rb.s} C=${rc.s}`);
const gagnant = rb.s === 200 ? B : C, perdant = rb.s === 200 ? C : B;
r = await join(perdant, 'INV1', 'Retard');
t('invitation déjà utilisée : refusée ensuite', r.s !== 200);
r = await join(D, 'INV2', 'Dan');
t('invitation expirée : refusée', r.s !== 200);
r = await commit(D.tok, [set(`groupes/g1/membres/${D.uid}`, { nom: 'Dan', role: 'membre', code: 'INV3' }, { exists: false })]);
t('inscription sans consommer l\'invitation : refusée', r.s !== 200);
r = await commit(D.tok, [set(`groupes/g1/membres/${D.uid}`, { nom: 'Dan', role: 'organisateur', code: 'INV3' }, { exists: false }), upd('groupes/g1/invitations/INV3', { utilise: true, utilisePar: D.uid }, ['utilise', 'utilisePar'], { exists: true })]);
t('s\'inscrire directement comme organisateur : refusé', r.s !== 200);
r = await join(D, 'INV3', 'Dan');
t('invitation valide : inscription acceptée', r.s === 200, JSON.stringify(r.j).slice(0, 200));

// 4. Roues : création (avec configuration), droits, annonces de partage
const roue = (u, id, extra = []) => commit(u.tok, [set(`groupes/g1/roues/${id}`, { nom: 'Roue ' + id, proprietaire: u.uid, config: { theme: 3, people: [{ id: 'p1', name: 'Bob' }] } }, { exists: false }), set(`groupes/g1/roues/${id}/acces/${u.uid}`, { ok: true }, { exists: false }), ...extra]);
r = await roue(perdant, 'rX');
t('un non-membre ne peut pas créer de roue', r.s !== 200);
r = await roue(gagnant, 'r1');
t('un membre crée une roue avec sa configuration', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await commit(gagnant.tok, [set('groupes/g1/roues/r9', { nom: 'sans accès propre', proprietaire: gagnant.uid }, { exists: false })]);
t('création sans son propre accès dans la même écriture : refusée', r.s !== 200);
r = await commit(D.tok, [set('groupes/g1/roues/r8', { nom: 'faux proprio', proprietaire: gagnant.uid, config: {} }, { exists: false }), set(`groupes/g1/roues/r8/acces/${D.uid}`, { ok: true }, { exists: false })]);
t('désigner un autre membre comme propriétaire : refusé', r.s !== 200);
r = await get(A.tok, 'groupes/g1/roues/r1');
t('l\'organisateur n\'a AUCUN accès implicite à la roue d\'un membre', r.s === 403, String(r.s));
r = await get(D.tok, 'groupes/g1/roues/r1');
t('membre sans accès : lecture refusée', r.s === 403, String(r.s));
r = await commit(D.tok, [set(`groupes/g1/roues/r1/acces/${D.uid}`, { ok: true })]);
t('un membre ne peut pas se donner accès', r.s !== 200);
r = await commit(gagnant.tok, [set(`groupes/g1/roues/r1/acces/${D.uid}`, { ok: true })]);
t('le propriétaire partage la roue avec un autre membre', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await get(D.tok, 'groupes/g1/roues/r1');
t('après partage : roue lisible par ce membre', r.s === 200);
r = await commit(gagnant.tok, [set(`groupes/g1/roues/r1/acces/${perdant.uid}`, { ok: true })]);
t('partager avec un non-membre du groupe : refusé', r.s !== 200);
r = await commit(D.tok, [set(`groupes/g1/roues/r1/acces/${A.uid}`, { ok: true })]);
t('un simple accès ne permet pas de repartager', r.s !== 200);
r = await commit(D.tok, [upd('groupes/g1/roues/r1', { nom: 'détournée' }, ['nom'])]);
t('un non-propriétaire ne peut pas modifier la configuration', r.s !== 200);
r = await commit(gagnant.tok, [upd('groupes/g1/roues/r1', { nom: 'Roue r1 renommée', config: { theme: 4 } }, ['nom', 'config'])]);
t('le propriétaire met à jour la configuration', r.s === 200, JSON.stringify(r.j).slice(0, 200));

// 5. Annonces de partage (partages)
r = await commit(gagnant.tok, [set(`groupes/g1/membres/${D.uid}/partages/r1`, { par: gagnant.uid })]);
t('le propriétaire annonce la roue au membre', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await get(D.tok, `groupes/g1/membres/${D.uid}/partages`);
t('le membre liste ses annonces de partage', r.s === 200 && JSON.stringify(r.j).includes('r1'), String(r.s));
r = await get(A.tok, `groupes/g1/membres/${D.uid}/partages`);
t('les annonces d\'un autre membre ne se lisent pas', r.s === 403, String(r.s));
r = await commit(D.tok, [set(`groupes/g1/membres/${D.uid}/partages/r1`, { par: D.uid })]);
t('le membre ne peut pas écrire ses propres annonces', r.s !== 200);
r = await commit(D.tok, [set(`groupes/g1/membres/${A.uid}/partages/r1`, { par: D.uid })]);
t('un membre ne peut pas annoncer la roue d\'un autre', r.s !== 200);
r = await commit(gagnant.tok, [set(`groupes/g1/membres/${perdant.uid}/partages/r1`, { par: gagnant.uid })]);
t('annoncer à quelqu\'un qui n\'est pas membre : refusé', r.s !== 200);

// 6. Tours : création seule, premier gagnant, correction par le propriétaire
const tour = (u, rid, n, texte) => commit(u.tok, [set(`groupes/g1/roues/${rid}/tours/${n}`, { numero: String(n), options: { res: { assign: { p1: [{ type: 'task', task: 0 }] }, texte } }, auteur: u.uid }, { exists: false })]);
r = await tour(gagnant, 'r1', 0, 'a');
t('le propriétaire valide un tour (résultat complet en carte)', r.s === 200, JSON.stringify(r.j).slice(0, 300));
r = await tour(D, 'r1', 0, 'b');
t('le même tour par un autre ensuite : refusé (création seule)', r.s !== 200);
const [t1, t2] = await Promise.all([tour(gagnant, 'r1', 1, 'a'), tour(D, 'r1', 1, 'b')]);
t('deux validations en parallèle : un seul succès', (t1.s === 200) !== (t2.s === 200), `A=${t1.s} D=${t2.s}`);
r = await commit(D.tok, [upd(`groupes/g1/roues/r1/tours/0`, { options: { res: { assign: {} } } }, ['options'])]);
t('un membre ne peut pas modifier un tour validé', r.s !== 200);
r = await commit(D.tok, [del(`groupes/g1/roues/r1/tours/0`)]);
t('un membre ne peut pas supprimer un tour validé', r.s !== 200);
r = await get(D.tok, 'groupes/g1/roues/r1/tours/0');
t('le membre avec accès relit le tour officiel', r.s === 200 && JSON.stringify(r.j).includes('p1'), String(r.s));
r = await commit(A.tok, [del(`groupes/g1/roues/r1/tours/0`)]);
t('l\'organisateur sans accès ne peut pas supprimer le tour', r.s !== 200);
r = await commit(gagnant.tok, [del(`groupes/g1/roues/r1/tours/0`)]);
t('le propriétaire peut corriger (supprimer un tour)', r.s === 200, JSON.stringify(r.j).slice(0, 200));

// 7. Révocation d'accès et retrait d'un membre
r = await commit(gagnant.tok, [del(`groupes/g1/roues/r1/acces/${D.uid}`), del(`groupes/g1/membres/${D.uid}/partages/r1`)]);
t('le propriétaire révoque l\'accès et retire l\'annonce', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await get(D.tok, 'groupes/g1/roues/r1');
t('après révocation : lecture refusée par le serveur', r.s === 403, String(r.s));
r = await commit(gagnant.tok, [del(`groupes/g1/membres/${D.uid}`)]);
t('un propriétaire non organisateur ne peut pas retirer un membre', r.s !== 200);
r = await commit(A.tok, [del(`groupes/g1/membres/${D.uid}`)]);
t('l\'organisateur retire un membre du groupe', r.s === 200, JSON.stringify(r.j).slice(0, 200));
r = await get(D.tok, `groupes/g1/membres/${D.uid}/partages`);
t('le membre retiré ne peut plus lire ses annonces', r.s === 403, String(r.s));
r = await commit(A.tok, [del(`groupes/g1/membres/${A.uid}`)]);
t('l\'organisateur ne peut pas se retirer lui-même', r.s !== 200);

console.log((ko === 0 ? 'REGLES OK' : 'REGLES ECHEC') + ' (' + ok + ' réussites, ' + ko + ' échecs)');
process.exit(ko === 0 ? 0 : 1);
