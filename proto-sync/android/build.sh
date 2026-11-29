#!/usr/bin/env bash
# APK de test jetable (paquet app.akiletour.synctest, permission Internet) : aapt2 + javac + d8 + apksigner. Clé de débogage jetable.
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$HOME/droid/sdk}"; API="${ANDROID_API:-36}"; BT="$SDK/build-tools/${BUILD_TOOLS:-36.0.0}"; PLAT="$SDK/platforms/android-$API/android.jar"
OUT=out; rm -rf "$OUT"; mkdir -p "$OUT/classes" "$OUT/dex"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$PLAT" --manifest src/main/AndroidManifest.xml --min-sdk-version 24 --target-sdk-version "$API" --version-code 1 --version-name 0.0.1-essai
javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -classpath "$PLAT" -d "$OUT/classes" $(find src/main/java ../java -name '*.java' ! -name 'EssaiJava.java') ../java/EssaiJava.java
"$BT/d8" --lib "$PLAT" --min-api 24 --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
cp "$OUT/base.apk" "$OUT/unsigned.apk"; (cd "$OUT/dex" && zip -q -j ../unsigned.apk classes.dex)
"$BT/zipalign" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
[ -f "$OUT/debug.jks" ] || keytool -genkeypair -keystore "$OUT/debug.jks" -storepass android -keypass android -alias t -keyalg RSA -keysize 2048 -validity 3 -dname "CN=essai jetable"
export KPASS=android
"$BT/apksigner" sign --ks "$OUT/debug.jks" --ks-pass env:KPASS --key-pass env:KPASS --out "$OUT/synctest.apk" "$OUT/aligned.apk"
ls -l "$OUT/synctest.apk"
