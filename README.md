# 🏔️ Mayrhofen Winter Games 2027

Mobiele webapp (PWA) voor een vriendengroep van 18 personen op wintersport in Mayrhofen, 9 t/m 16 januari 2027: live klassementen, dagelijkse anonieme stemrondes, voorspellingen, skistatistieken, gezamenlijk fotoalbum, gedeelde uitgaven en een Awardshow voor de finaleavond.

👉 **Online zetten en beheren: zie [HANDLEIDING.md](HANDLEIDING.md)** (Nederlands, stap voor stap).

## Functies
- Inloggen met naam + persoonlijke pincode (bcrypt-gehasht, blokkade na 5 foute pogingen), deelnemers en beheerders
- Dashboard met countdown, vakantiedag, positie, punten, actieve stemrondes, foto's, uitslagen en groepsactiviteit
- Skistatistieken per dag (km, afdalingen, hoogtemeters, liftritten, skitijd, routes, max. snelheid) met dag- en weekklassementen
- Stemrondes: 11 categorieën, beheerder kiest er dagelijks 5, anoniem, niet op jezelf, één stem per categorie (ook bij meerdere apparaten), uitslag verborgen tot bekendmaking, geanimeerd podium, 5/3/1 punten met gedeelde plaatsen bij gelijke stand
- Voorspellingen met deadline (afgedwongen in de database), 3 punten per juist antwoord
- 8 realtime klassementen met medailles en positieverandering
- Fotoalbum: uploaden met automatische compressie, per dag, likes, reacties, foto van de dag, opslaan op telefoon
- Uitgaven à la WieBetaaltWat: eerlijk verdelen op centen, saldo's, minimale afrekening, kopiëren voor WhatsApp
- Finaleavond / Awardshow, geschikt voor tv
- Beheeromgeving: deelnemers, pincodes, stemrondes, categorieën, voorspellingen, correcties, bonuspunten, awards, moderatie, finale, export, logboek

## Techniek
React 19 · TypeScript · Tailwind CSS 4 · Vite · vite-plugin-pwa · Supabase (Postgres + RLS, Realtime, Storage, anonieme auth + pincode-koppeling). Tijdzone Europe/Vienna.

```
supabase/migrations/   databaseschema, beveiliging (RLS) en functies
supabase/seed.sql      18 deelnemers, categorieën, voorspellingsvragen
supabase/testdata.sql  optionele testgegevens
src/                   frontend
tests/e2e.mjs          68 beveiligings- en functietests tegen lokale Supabase
```

## Lokaal ontwikkelen
```bash
npm install
npx supabase start && npx supabase db reset
cp .env.example .env.local   # vul lokale URL + anon key in (zie output van supabase start)
npm run dev
SUPABASE_ANON_KEY=... npm run test:e2e
```
