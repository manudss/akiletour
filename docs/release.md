# Release automatique

Ce dépôt a un workflow `release` (`.github/workflows/release.yml`). Sur `main`, après une PR fusionnée (fusion ordinaire, squash ou rebase), il publie `v1.0.N` avec `akiletour.apk`, `akiletour-1.0.N.apk`, `akiletour-1.0.N.aab` et `SHA256SUMS.txt`.

Conditions vérifiées avant publication :
- le commit de main vient d'une PR fusionnée, dont les contrôles `build` et `emulator (34)` étaient verts ;
- tests de logique, signature avec la clé stable des secrets (`AKILETOUR_KEYSTORE_B64`, `AKILETOUR_KEYSTORE_PASS`, `AKILETOUR_KEY_ALIAS`), empreinte du certificat de l'APK et de l'AAB comparée à l'empreinte épinglée, `versionCode` attendu, AAB validé par bundletool ;
- si les contrôles de la PR ne sont pas finis, le workflow attend jusqu'à 20 min, puis échoue visiblement (rien n'est perdu en silence : relancer le workflow) ;
- le fichier `akiletour-1.0.N-universel.apk` (généré depuis l'AAB, même clé, empreinte vérifiée) est joint aussi ;
- une release existante n'est jamais remplacée ; brouillon, téléversement, puis publication.

`versionCode` = 200000 + N, au-dessus des préversions `-test`.

Tant que `main` n'a pas l'appli, le workflow ne fait rien et reste vert. Sur une branche `feat/**` ou à la main, il fait une répétition complète sans rien publier (fichiers en artefact).

La publication sur Google Play n'est pas automatique. bundletool ne remplace pas la Console Play.

Une release par PR fusionnée (fusion ordinaire, squash ou rebase multi-commits : une seule release par PR). Le job `plan` (.github/scripts/release-plan.js, testé sur de vrais dépôts git jetables par release-plan.test.js) liste les PR fusionnées depuis la plus ancienne release v1.0, sans release (marqueur "Fusion PR #N" dans la release). Elles sont traitées dans l'ordre. Un échec arrête la suite : corriger puis relancer, ou étiqueter la PR `sans-release`. Première release : seulement la fusion la plus récente. Les numéros tiennent compte des tags.
