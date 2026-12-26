#!/usr/bin/env bash
# Bouwt de APK zonder Android Studio, met de pakketten uit Ubuntu:
#   apt-get install aapt apksigner zipalign dalvik-exchange default-jdk
# Nodig in de omgeving:
#   BONNIE_KEYSTORE       pad naar de sleutel (NOOIT in deze map of op GitHub zetten)
#   BONNIE_KEYSTORE_PASS  bestand met het wachtwoord
# Updates installeren alleen over de oude app heen als ze met dezelfde sleutel zijn getekend.
set -euo pipefail
hier="$(cd "$(dirname "$0")" && pwd)"
bouw="$hier/build"
versie="$(cat "$hier/../VERSIE")"
IFS=. read -r a b c <<<"$versie"
code=$((a * 10000 + b * 100 + c))
# De Android-klassen en -bronnen om tegen te bouwen (Android 14), van Maven Central.
sdk="${ANDROID_ALL_JAR:-$HOME/.cache/bonnie/android-all-14.jar}"
if [ ! -f "$sdk" ]; then
  mkdir -p "$(dirname "$sdk")"
  curl -fsSL -o "$sdk.deel" https://repo1.maven.org/maven2/org/robolectric/android-all/14-robolectric-10818077/android-all-14-robolectric-10818077.jar
  mv "$sdk.deel" "$sdk"
fi

rm -rf "$bouw"
mkdir -p "$bouw/classes" "$bouw/assets"
"$hier/../www.sh" "$bouw/assets/www"

javac -nowarn -Xlint:-options --release 8 -classpath "$sdk" -encoding UTF-8 \
  -d "$bouw/classes" "$hier"/src/nl/bonnie/kassa/*.java
dalvik-exchange --dex --min-sdk-version=26 --output="$bouw/classes.dex" "$bouw/classes"
aapt package -f -M "$hier/AndroidManifest.xml" -S "$hier/res" -A "$bouw/assets" -I "$sdk" \
  --min-sdk-version 26 --target-sdk-version 34 --version-code "$code" --version-name "$versie" \
  -F "$bouw/ruw.apk"
(cd "$bouw" && aapt add ruw.apk classes.dex >/dev/null)
zipalign -f 4 "$bouw/ruw.apk" "$bouw/klaar.apk"
apksigner sign --ks "$BONNIE_KEYSTORE" --ks-pass "file:$BONNIE_KEYSTORE_PASS" \
  --out "$bouw/Bonnie-$versie.apk" "$bouw/klaar.apk"
apksigner verify --verbose "$bouw/Bonnie-$versie.apk"
echo "Klaar: $bouw/Bonnie-$versie.apk"
