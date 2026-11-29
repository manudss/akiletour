#!/bin/sh
# Garde-fou : le job échoue si le test s'arrête avant son marqueur final, ou si un bloc attendu n'a pas terminé.
# REQUIRE_MARKERS : textes (un par ligne) qui doivent apparaître dans la sortie, en plus du marqueur final.
mkdir -p e2e-out
node tests/android-e2e.js > e2e-out/run.log 2>&1
code=$?
cat e2e-out/run.log
if [ "$code" -ne 0 ]; then echo "GARDE-FOU: le test s'est terminé avec le code $code"; exit 1; fi
if ! grep -q "Android E2E OK" e2e-out/run.log; then echo "GARDE-FOU: marqueur final 'Android E2E OK' absent, le test s'est arrêté avant la fin"; exit 1; fi
if grep -q "^ECHEC" e2e-out/run.log; then echo "GARDE-FOU: au moins une ligne ECHEC"; exit 1; fi
missing=0
printf '%s\n' "aucun plantage après mise à jour réelle${REQUIRE_MARKERS:+
$REQUIRE_MARKERS}" | while IFS= read -r m; do
  [ -z "$m" ] && continue
  if ! grep -qF "$m" e2e-out/run.log; then echo "GARDE-FOU: bloc attendu non terminé : $m"; echo x > e2e-out/.missing; fi
done
if [ -f e2e-out/.missing ]; then rm -f e2e-out/.missing; exit 1; fi
echo "GARDE-FOU: marqueur final et blocs attendus présents"
