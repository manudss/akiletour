#!/bin/sh
# Lancé dans l'émulateur Android : installe l'APK d'essai, le lance, lit le marqueur dans logcat.
set -u
adb install -r proto-sync/android/out/synctest.apk || { echo "ECHEC: installation de l'APK d'essai"; exit 1; }
adb logcat -c
adb shell am start -n app.akiletour.synctest/.MainActivity
i=0
while [ $i -lt 60 ]; do
  adb logcat -d -s AKISYNC:I > /tmp/akisync.log 2>&1
  grep -q "ESSAI ANDROID" /tmp/akisync.log && break
  i=$((i+1)); sleep 2
done
cat /tmp/akisync.log
grep -q "ESSAI ANDROID OK" /tmp/akisync.log || { echo "ECHEC: marqueur ESSAI ANDROID OK absent"; exit 1; }
if grep -q "^.*ECHEC:" /tmp/akisync.log; then echo "ECHEC: une vérification a échoué"; exit 1; fi
echo "GARDE-FOU ANDROID: marqueur final présent, zéro ECHEC"
