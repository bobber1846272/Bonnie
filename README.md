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
Licenties zet je in de tabel `zaken` (`licentie_tot`).
