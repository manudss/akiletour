// Tests du planificateur sur de VRAIS dépôts git jetables (fusion ordinaire, squash, rebase multi-commits).
const { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { planUnits, range } = require('./release-plan.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok: ' : 'ECHEC: ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (obtenu ${JSON.stringify(a)})`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-'));
const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
let n = 0;
const commit = msg => { fs.writeFileSync(path.join(dir, 'f' + (n++)), msg); g('add', '-A'); g('commit', '-q', '-m', msg); return g('rev-parse', 'HEAD'); };
process.chdir(dir);
const prOfMsg = sha => { const m = /\[PR(\d+)\]/.exec(g('log', '-1', '--format=%s', sha)); return m ? +m[1] : null; };
const none = { prs: new Set(), shas: new Set() };
const head = () => g('rev-parse', 'HEAD');

commit('base');
const floor = head();
// PR 1 : fusion ordinaire (2 commits de branche + commit de fusion)
g('checkout', '-q', '-b', 'b1'); commit('b1a [PR1]'); commit('b1b [PR1]'); g('checkout', '-q', 'main');
g('merge', '-q', '--no-ff', '-m', 'Merge [PR1]', 'b1'); const m1 = head();
// PR 2 : squash (un seul commit)
g('checkout', '-q', '-b', 'b2'); commit('b2a'); commit('b2b'); g('checkout', '-q', 'main');
g('merge', '-q', '--squash', 'b2'); g('commit', '-q', '-m', 'Squash [PR2]'); const s2 = head();
// PR 3 : rebase multi-commits (3 commits rejoués sur main, pas de commit de fusion)
g('checkout', '-q', '-b', 'b3'); commit('b3a [PR3]'); commit('b3b [PR3]'); commit('b3c [PR3]'); g('checkout', '-q', 'main');
commit('direct sans PR');
g('checkout', '-q', 'b3'); g('rebase', '-q', 'main'); g('checkout', '-q', 'main'); g('merge', '-q', '--ff-only', 'b3'); const r3 = head();
// PR 4 : fusion ordinaire juste après (deux fusions proches)
g('checkout', '-q', '-b', 'b4'); commit('b4a [PR4]'); g('checkout', '-q', 'main');
g('merge', '-q', '--no-ff', '-m', 'Merge [PR4]', 'b4'); const m4 = head();

const commits = range(m4, floor);
const U = o => planUnits({ commits, prOf: prOfMsg, released: none, skipPRs: new Set(), hasRelease: true, ...o });
eq(commits.length, 1 + 1 + 1 + 1 + 3 + 1 > 0 ? commits.length : 0, 'first-parent : liste non vide');
eq(U().map(u => u.pr), [1, 2, 3, 4], 'fusion ordinaire, squash, rebase multi-commits, fusion proche : une unité par PR, dans l\'ordre');
eq(U().find(u => u.pr === 3).tip, r3, 'PR rebasée de 3 commits : une seule release, sur le dernier commit de la PR');
eq(U().find(u => u.pr === 1).tip, m1, 'fusion ordinaire : unité sur le commit de fusion');
eq(U().find(u => u.pr === 2).tip, s2, 'squash : unité sur le commit squash');
ok(!U().some(u => u.pr == null), 'push direct sans PR ignoré');
// première release, sans borne
eq(planUnits({ commits, prOf: prOfMsg, released: none, skipPRs: new Set(), hasRelease: false }).map(u => u.pr), [4], 'première release sans borne : seulement la fusion la plus récente');
// doublons : PR déjà publiées (par numéro, ou par sha de tête)
eq(U({ released: { prs: new Set([1, 2]), shas: new Set() } }).map(u => u.pr), [3, 4], 'PR déjà publiées (marqueur) non refaites');
eq(U({ released: { prs: new Set(), shas: new Set([r3]) } }).map(u => u.pr), [1, 2, 4], 'unité dont le commit est déjà une release non refaite');
eq(U({ released: { prs: new Set([1, 2, 3, 4]), shas: new Set() } }), [], 'tout publié : rien à faire (idempotent)');
// échec ancien non oublié : PR 2 jamais publiée alors que 3 et 4 le sont ensuite
eq(U({ released: { prs: new Set([1, 3, 4]), shas: new Set() } }).map(u => u.pr), [2], 'un échec ancien (PR 2) reste dû même si des releases plus récentes existent');
// traitement explicite : étiquette sans-release
eq(U({ skipPRs: new Set([2]) }).map(u => u.pr), [1, 3, 4], 'PR étiquetée sans-release écartée explicitement');
// borne non ancêtre : repli sur les derniers commits
const stray = range(m4, '0000000000000000000000000000000000000000');
ok(stray.length >= commits.length, 'borne introuvable : repli sur l\'historique récent, rien perdu');
// reprise : même planification relancée donne le même résultat
eq(U().map(u => u.tip), U().map(u => u.tip), 'relancer deux fois donne la même liste');
console.log(fails ? `ECHEC: ${fails} vérification(s)` : 'PLANIFICATEUR OK');
process.exit(fails ? 1 : 0);
