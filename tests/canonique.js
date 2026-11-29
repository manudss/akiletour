/* Comparaison d'égalité métier pour les états synchronisés : l'ordre des clés d'un objet
   est un artefact de sérialisation (le transit Firestore/Java ne conserve pas l'ordre
   d'insertion), tandis que l'ordre des tableaux, les types et les valeurs sont métier.
   canon(x) sérialise une chaîne JSON avec les clés d'objets triées récursivement ;
   deux états sont égaux si et seulement si leurs canon sont égaux. */
const canon = x => JSON.stringify(JSON.parse(x), (k, v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.keys(v).sort().reduce((o, kk) => (o[kk] = v[kk], o), {})
    : v);
module.exports = { canon };
