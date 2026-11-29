# Prototype de synchro Firebase (jetable, séparé de l'appli)

Branche : feat/proto-synchro-firebase. Rien dans l'appli n'est modifié.

Ce que ce prototype essaie (émulateur Firebase local, API REST comme le ferait le code Android) :
amorçage du premier organisateur, invitation à usage unique (inscription et marquage dans un seul commit),
accès par roue, création unique d'un tour, révocation, requête incrémentale.

Lancer : `npm install && npm run essai` (Java 11 ou plus, firebase-tools 13). Succès = la ligne finale
`ESSAI EMULATEUR OK` et zéro ligne `ECHEC`.

Limites : émulateur, pas un vrai projet Google. Non essayés : connexion anonyme réelle, quotas réels,
restriction de clé, appels depuis Android, comportement hors ligne, cadence d'interrogation sur téléphone.

## Client REST en Java
`java/SyncClient.java` n'utilise que HttpURLConnection (disponible sur Android) ; `npm run essai-java` le teste sur
l'émulateur, sur une JVM de bureau, PAS sur un téléphone ni dans la WebView. Succès : `ESSAI JAVA OK`.
