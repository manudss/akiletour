#!/bin/sh
# Lancé dans l'émulateur Android : installe l'APK SDK, le lance, lit logcat.
set -u
APK=proto-sync/android-sdk/app/build/outputs/apk/debug/app-debug.apk
adb install -r "$APK" || { echo "ECHEC: installation"; exit 1; }
adb logcat -c
adb shell am start -n app.akiletour.synctestsdk/.MainActivity --es cle "$SYNC_KEY" --es projet "$SYNC_PROJECT" --es appid "$SYNC_APPID" --es code "$SYNC_CODE" >/dev/null
i=0
while [ $i -lt 90 ]; do
  adb logcat -d -s AKISDK:I > /tmp/akisdk.log 2>&1
  grep -q "ESSAI SDK" /tmp/akisdk.log && break
  i=$((i+1)); sleep 2
done
cat /tmp/akisdk.log
grep -q "MODE VRAI PROJET" /tmp/akisdk.log || { echo "ECHEC: pas en mode vrai projet"; exit 1; }
grep -q "ESSAI SDK OK" /tmp/akisdk.log || { echo "ECHEC: marqueur ESSAI SDK OK absent"; exit 1; }
if grep -q "ECHEC:" /tmp/akisdk.log; then echo "ECHEC: une vérification a échoué"; exit 1; fi
echo "GARDE-FOU SDK: marqueur final présent, zéro ECHEC"
