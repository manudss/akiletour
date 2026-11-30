// Met à jour le numéro de version affiché par la page de présentation (docs/index.html)
// avec le tag de la dernière release publiée. Appelé par le workflow Pages au moment du déploiement.
// Usage : node .github/scripts/page-version.js <fichier.html> <tag, ex. v1.0.5>
const fs = require('fs');
const MARQUE = /<span id="version">[^<]*<\/span>/;
function injecter(html, tag) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag || '')) throw new Error('tag de release invalide : ' + tag);
  if (!MARQUE.test(html)) throw new Error('repère <span id="version"> absent de la page');
  return html.replace(MARQUE, '<span id="version">Version ' + tag.slice(1) + '</span>');
}
module.exports = { injecter };
if (require.main === module) {
  const [fichier, tag] = process.argv.slice(2);
  fs.writeFileSync(fichier, injecter(fs.readFileSync(fichier, 'utf8'), tag));
  console.log('page : version ' + tag.slice(1));
}
