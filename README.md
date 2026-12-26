# Bonnie horecakassa

Kassasysteem voor de horeca: tafels, keuken- en barscherm, gangen, afrekenen, bonnen,
cadeaubonnen, spaarkaarten, klanten, reserveringen, voorraad, personeel en overzicht.

## Hoe het in elkaar zit

- `index.html` is de hele kassa (één bestand, geen build-stap).
- `bonnie-cloud.js` regelt de login per zaak en de opslag in Supabase.
- `sw.js` zorgt dat de app ook opent zonder internet.
- `supabase/migrations/` bevat de database: tabellen, beveiliging en de regels voor bonnen.

## Online zetten

Importeer deze map in Vercel (Add New → Project → Import). Er is niets in te stellen:
geen build command en geen output map nodig.

## Database

Supabase-project `Bonnie` (eu-central-1). Elke zaak ziet alleen zijn eigen gegevens.
Bonnen en dagafsluitingen kunnen niet worden gewist, en een bon met zegel kan niet worden aangepast.
Licenties staan in `beheer.licenties` en beheer je met de licentiemaker (een privépagina, niet in deze repo).
Elke wijziging gaat vanzelf door naar `zaken` (`licentie_status`, `licentie_tot`), en daar leest de kassa de stand uit.

## Apps voor Android en Windows

In `apps/` staan twee apps die de kassa zelf bij zich hebben. Ze werken met dezelfde database als de
website, dus alle apparaten van een zaak zien dezelfde gegevens. De website hoeft er niet voor online te staan.

- `apps/VERSIE`: het versienummer. Verhoog dit bij elke nieuwe versie, anders is een update niet te installeren.
- `apps/android/build.sh`: maakt de APK (Android 8 en nieuwer). De sleutel om te tekenen staat niet op GitHub;
  zonder dezelfde sleutel kan een nieuwe versie niet over de oude heen.
- `apps/android/test.js`: test de APK op een emulator; GitHub Actions doet dat bij elke wijziging.
- `apps/windows`: `npm ci`, `npm test` en `npm run build` (op Windows). GitHub Actions bouwt en test de
  installer ook bij elke wijziging in die map; je downloadt hem onder Actions, bij Artifacts.

Na een wijziging in `index.html` of `bonnie-cloud.js` moeten de apps opnieuw gebouwd worden.
