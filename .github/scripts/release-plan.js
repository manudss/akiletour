// Planificateur de releases : une release PAR PR fusionnée, dans l'ordre, rattrapage idempotent.
// Pure logique (testée sans GitHub) + petite partie CLI qui lit git et l'API.
const { execFileSync } = require('child_process');

// commits : sha des commits first-parent de main, du plus ancien au plus récent, dans la zone à examiner.
// prOf(sha) : numéro de la PR fusionnée associée, ou null (push direct). skipPRs : PR marquées "sans-release".
// released : { prs:Set<number>, shas:Set<string> } déjà publiées (brouillons compris). hasRelease : une release v1.0.N existe déjà.
function planUnits({ commits, prOf, released, skipPRs, hasRelease }) {
  const units = new Map(); // pr -> { pr, tip, order }
  commits.forEach((sha, i) => {
    const pr = prOf(sha);
    if (pr == null) return;
    const u = units.get(pr);
    if (u) { u.tip = sha; u.order = i; } else units.set(pr, { pr, tip: sha, order: i });
  });
  let list = [...units.values()].sort((a, b) => a.order - b.order);
  if (!hasRelease) return list.slice(-1); // première release : sans borne, seulement la fusion la plus récente
  return list.filter(u => !released.prs.has(u.pr) && !released.shas.has(u.tip) && !skipPRs.has(u.pr));
}

function git(...a) { return execFileSync('git', a, { encoding: 'utf8' }).trim(); }
function gh(...a) { return execFileSync('gh', ['api', ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim(); }

function range(head, floorSha) {
  let base = null;
  if (floorSha) { try { git('cat-file', '-e', floorSha + '^{commit}'); git('merge-base', '--is-ancestor', floorSha, head); base = floorSha; } catch (e) { base = null; } }
  const args = ['rev-list', '--first-parent', '--reverse', base ? `${base}..${head}` : head];
  const all = git(...args).split('\n').filter(Boolean);
  return all.slice(-100);
}

function releasesFromApi(repo) {
  const out = gh('--paginate', `repos/${repo}/releases?per_page=100`, '--jq', '.[]|select(.tag_name|test("^v1\\\\.0\\\\.[0-9]+$"))|{n:(.tag_name|ltrimstr("v1.0.")|tonumber),sha:.target_commitish,body:(.body//"")}');
  return out ? out.split('\n').map(l => JSON.parse(l)) : [];
}

function cli() {
  const repo = process.env.GITHUB_REPOSITORY, head = process.env.GITHUB_SHA;
  const rel = releasesFromApi(repo).sort((a, b) => a.n - b.n);
  const released = { prs: new Set(), shas: new Set(rel.map(r => r.sha)) };
  for (const r of rel) for (const m of r.body.matchAll(/Fusion PR #(\d+)/g)) released.prs.add(+m[1]);
  const floor = rel.length ? rel[0].sha : null; // plus ancienne release v1.0 : tout ce qui suit doit avoir sa release
  const commits = range(head, floor);
  const cache = new Map(), skip = new Set();
  const prOf = sha => {
    if (!cache.has(sha)) {
      const prs = JSON.parse(gh(`repos/${repo}/commits/${sha}/pulls`, '--jq', '[.[]|select(.merged_at!=null and .base.ref=="main")|{n:.number,l:[.labels[].name]}]'));
      cache.set(sha, prs.length ? prs[0].n : null);
      if (prs.length && prs[0].l.includes('sans-release')) skip.add(prs[0].n);
    }
    return cache.get(sha);
  };
  const units = planUnits({ commits, prOf, released, skipPRs: skip, hasRelease: rel.length > 0 });
  // prOf a rempli skip pendant planUnits ; refiltrer par sécurité
  return units.filter(u => !skip.has(u.pr));
}

module.exports = { planUnits, range };
if (require.main === module) {
  const units = cli();
  console.log('PR à publier, dans l\'ordre:', JSON.stringify(units));
  const matrix = JSON.stringify(units.map(u => ({ sha: u.tip, pr: u.pr })));
  if (process.env.GITHUB_OUTPUT) require('fs').appendFileSync(process.env.GITHUB_OUTPUT, `include=${matrix}\ncount=${units.length}\n`);
}
