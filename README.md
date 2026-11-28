# Akiletour?

Appli Android pour gérer les tours de tâches entre plusieurs personnes : calendrier de l'Avent, roue, rotation équitable, historique. Hors ligne, sans compte.

- Coque Android (WebView) + HTML/CSS/JS dans `app/src/main/assets`, construite sans Gradle (`scripts/build-apk.sh`).
- Équité : `logic.js`, testée par `npm run test:logic`. Interface testée par `npm run test:ui` (Chrome).
- Versions : chaque PR fusionnée sur `main` publie `v1.0.N` (APK, AAB, SHA256SUMS), signée avec la clé stable des secrets du dépôt (empreinte épinglée dans `.github/workflows/android.yml`).
- Données : stockées sur l'appareil (localStorage) ; export / import par copie de texte.
