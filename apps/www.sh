#!/usr/bin/env bash
# Zet de bestanden van Bonnie klaar die in de apps mee gaan. Gebruik: www.sh <doelmap>
set -euo pipefail
bron="$(cd "$(dirname "$0")/.." && pwd)"
doel="$1"
rm -rf "$doel"
mkdir -p "$doel/vendor"
cp "$bron"/{index.html,bonnie-cloud.js,manifest.webmanifest,icon.svg,icon-192.png,icon-512.png,icon-512-maskable.png} "$doel/"
cp "$bron"/vendor/* "$doel/vendor/"
