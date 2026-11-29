# Release automatique (comme pour PDF Focus Reader et Tour à tour)

Chaque PR fusionnée dans `main` publie une release GitHub `v1.0.N` avec :
- `akiletour.apk` et `akiletour-1.0.N.apk` : installation directe, mise à jour par-dessus la version précédente ;
- `akiletour-1.0.N.aab` : fichier pour Google Play ;
- `SHA256SUMS.txt`.

Conditions, toutes vérifiées par le workflow `android` avant publication :
- la PR est fusionnée dans `main` (fusion ordinaire ou squash ; une fusion par rebase est refusée) ;
- tests de logique et d'interface, et émulateur Android 14 verts (Android 16 est tenté, il ne bloque pas) ;
- la clé de signature stable vient des secrets du dépôt (`AKILETOUR_KEYSTORE_B64`, `AKILETOUR_KEYSTORE_PASS`, `AKILETOUR_KEY_ALIAS`), jamais de clé de débogage ;
- l'empreinte du certificat de l'APK et de l'AAB est comparée à l'empreinte épinglée ;
- la release est d'abord un brouillon, les fichiers sont téléversés, puis elle est publiée ; une release existante n'est jamais remplacée.

`versionCode` = 200000 + N, au-dessus des préversions `-test` (100010 pour la 0.1.9-test), pour que la première version stable s'installe par-dessus.

Répétition sans rien publier : lancer le workflow `android` à la main (workflow_dispatch) ou pousser une branche `feat/release-*` ;
le job `release-dry-run` construit les mêmes fichiers avec la vraie clé, vérifie l'empreinte, valide l'AAB, génère un APK universel
depuis l'AAB, et laisse le tout en artefact. Aucune release n'est créée.

Publication sur Google Play : non automatique, reste ta décision (compte développeur, clé d'envoi ou Play App Signing, fiche, déclarations).
