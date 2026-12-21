# Mayrhofen Winter Games 2027 — Handleiding

Deze handleiding legt uit hoe je de app online zet (eenmalig, ±20 minuten) en hoe je hem als beheerder gebruikt. Je hebt geen programmeerkennis nodig.

De app bestaat uit twee delen:

| Onderdeel | Wat | Gratis dienst |
|---|---|---|
| **Database, inloggen, foto-opslag, realtime** | Supabase | Free plan (500 MB database, 1 GB foto-opslag, 5 GB dataverkeer per maand, 200 gelijktijdige realtime-verbindingen) |
| **De website zelf** | Vercel (of Netlify) | Hobby/Free plan |

Voor 18 personen en een week vakantie is dat ruim voldoende. Foto's worden automatisch verkleind naar ±300–450 kB, dus 1 GB is genoeg voor ruim 2.000 foto's. In het album worden kleine miniaturen (±50 kB) getoond; de grote versie pas als je een foto opent. Zo blijft het dataverkeer ruim onder de 5 GB.

---

## Deel 1 — Online zetten (eenmalig)

### Stap 1. Supabase-project aanmaken
1. Ga naar **https://supabase.com** → *Start your project* → log in met je GitHub-account.
2. Klik **New project**.
   - Naam: `mayrhofen-winter-games`
   - Database password: kies een sterk wachtwoord en bewaar het (je hebt het normaal niet meer nodig).
   - Region: **Central EU (Frankfurt)** (dichtbij Oostenrijk = snel).
3. Wacht tot het project klaar is (±2 minuten).

### Stap 2. Database installeren
1. Open in Supabase links **SQL Editor** → **New query**.
2. Voer de bestanden in de map `supabase/migrations/` **op volgorde** uit (oudste datum eerst): open het bestand, kopieer de **volledige inhoud**, plak het in de SQL Editor en klik **Run**. Je moet telkens "Success. No rows returned" zien.
3. Maak een nieuwe query, plak de inhoud van `supabase/seed.sql` en klik **Run**.
   Onderaan verschijnt een tabel met de **18 deelnemers en hun pincodes**. Deelnemer 1 (Daan) is de beheerder. **Noteer de pincode van deelnemer 1** — daarmee log je straks in als beheerder. (Je kunt alle pincodes later ook in de app terugzien onder Beheer → Deelnemers.)
4. *(Optioneel, om te oefenen)* Plak de inhoud van `supabase/testdata.sql` en klik **Run**. Dit voegt fictieve skidagen, een stemronde, voorspellingen en uitgaven toe. Wis ze vóór vertrek via **Beheer → Finale & instellingen → Alle spelgegevens wissen**.

### Stap 3. Anoniem inloggen aanzetten (belangrijk!)
De app gebruikt pincodes in plaats van e-mailadressen. Daarvoor moet één schakelaar aan:
1. Supabase → **Authentication** → **Sign In / Providers** (soms: *Providers* of *Settings*).
2. Zet **Allow anonymous sign-ins** **aan** en klik **Save**.

> Waarom is dit veilig? Een anonieme sessie kan op zichzelf níets zien. Pas na het invoeren van de juiste pincode wordt het apparaat aan een deelnemer gekoppeld. Na 5 foute pogingen wordt die deelnemer 10 minuten geblokkeerd.

### Stap 4. Sleutels opzoeken
1. Supabase → **Project Settings** → **API** (of de knop **Connect** bovenaan).
2. Noteer:
   - **Project URL** — iets als `https://abcdefgh.supabase.co`
   - **anon public key** (of **Publishable key**, begint met `sb_publishable_`)

> Deze twee waarden zijn bedoeld om openbaar in een website te staan. Gebruik **nooit** de `service_role`/`secret` key in de app.

### Stap 5. Website publiceren op Vercel
1. Ga naar **https://vercel.com** → *Sign up* → **Continue with GitHub**.
2. **Add New… → Project** → kies de repository `mayrhofen-winter-games-2027` → **Import**.
   (Zie je de repository niet? Klik *Adjust GitHub App Permissions* en geef Vercel toegang.)
3. Framework Preset: **Vite** (wordt automatisch herkend).
4. Klap **Environment Variables** open en voeg toe:
   - `VITE_SUPABASE_URL` = jouw Project URL
   - `VITE_SUPABASE_ANON_KEY` = jouw anon/publishable key
5. Klik **Deploy**. Na ±1 minuut krijg je een link, bijvoorbeeld `https://mayrhofen-winter-games-2027.vercel.app`.
6. *(Optioneel)* Mooiere naam: Project → **Settings → Domains** → bijv. `mwg2027.vercel.app`.

**Alternatief Netlify:** *Add new site → Import from Git* → kies de repo. Build command `npm run build`, publish directory `dist`, en dezelfde twee environment variables. `netlify.toml` regelt de rest.

### Stap 6. Supabase vertellen wat je link is
Supabase → **Authentication → URL Configuration** → zet **Site URL** op je Vercel-link en klik **Save**.

### Stap 7. Testen en delen
1. Open de link op je telefoon, tik op **Daan**, voer de pincode in. Je bent nu beheerder.
2. Ga naar **Meer → Beheer → Deelnemers** en vul de echte namen in (tik op *Bewerken*). Zet eventueel een tweede beheerder.
3. Kopieer via **Pincodes om uit te delen → Kopieer** de lijst, en stuur iedereen **privé** zijn eigen pincode.
4. Deel de link in de WhatsApp-groep.

**Op het beginscherm zetten:**
- iPhone: open de link in **Safari** → deelknop → **Zet op beginscherm**.
- Android: open in **Chrome** → menu ⋮ → **App installeren** / **Toevoegen aan startscherm**.

> ⚠️ **Let op (gratis Supabase):** een gratis project wordt automatisch gepauzeerd na **7 dagen zonder enig gebruik**. Open de app dus minstens eens per week tot vertrek (tijdens de vakantie gebeurt dat vanzelf). Is hij toch gepauzeerd? Supabase → je project → **Restore**; alle gegevens blijven bewaard.

---

## Deel 2 — De app gebruiken als beheerder

Alles staat onder **Meer → Beheer**. Elke wijziging door een beheerder wordt automatisch vastgelegd in het **Logboek**.

### Vóór vertrek
- **Deelnemers**: namen, bijnamen, profielfoto's, beheerdersrechten, actief/inactief. Nieuwe deelnemer toevoegen = naam typen en op + drukken (krijgt direct een pincode).
- **Pincodes**: tik op het sleutel-icoon voor een nieuwe willekeurige pincode, of stel er zelf één in via *Bewerken*. Alle apparaten van die persoon worden dan uitgelogd. Iedereen kan zijn eigen pincode wijzigen via zijn profiel.
- **Voorspellingen**: vragen toevoegen/aanpassen, deadline instellen (standaard za 9 jan 08:00). Na de deadline kan niemand meer iets wijzigen — dat wordt door de database afgedwongen.
- **Testgegevens wissen**: Beheer → Finale & instellingen → typ `WISSEN` → *Alle spelgegevens wissen*. Deelnemers, pincodes, categorieën en vragen blijven staan.

### Elke dag tijdens de vakantie
1. **Stemronde aanmaken** (Beheer → Stemrondes): kies de dag, tik op **Kies 5 wisselend** (kiest de minst gebruikte categorieën) of kies zelf → *Stemronde aanmaken*.
2. **Openen** wanneer iedereen mag stemmen (bijv. bij de après-ski). Iedereen ziet live hoeveel mensen al gestemd hebben.
3. **Sluiten & winnaars berekenen** aan het eind van de avond.
4. **Uitslag bekendmaken 🏆** — iedereen ziet nu het geanimeerde podium en de punten tellen mee.
5. **Foto van de dag**: open een foto in het album en tik op *Foto v/d dag*.
6. Eventueel **bonus- of strafpunten** (Punten & awards) en **mededelingen** (Finale & instellingen).

### Puntentelling
| Onderdeel | Punten |
|---|---|
| Stemronde, per categorie | 1e plaats **5**, 2e plaats **3**, 3e plaats **1** |
| Juiste voorspelling | **3** (instelbaar per vraag) |
| Ski: dagtop 3 in kilometers, hoogtemeters en afdalingen | **3 / 2 / 1** per onderdeel per dag |
| Bonus/strafpunten en extra awards | door de beheerder |

- **Gelijke stand bij stemmen**: deelnemers met evenveel stemmen delen de plaats en krijgen allemaal de punten van die plaats; de volgende plaats(en) vervallen (bijv. twee keer 1e → de volgende is 3e). Wie 0 stemmen heeft krijgt geen punten.
- **Snelheid levert nooit punten op** (alleen ter informatie), om gevaarlijk skiën niet te belonen.
- Stemmen op jezelf kan niet; iedereen stemt één keer per categorie (ook bij meerdere telefoons). **Individuele stemmen zijn voor niemand zichtbaar**, ook niet voor beheerders.

### Skistatistieken (Slopes / Skiline)
Iedereen vult per dag zelf in: kilometers, afdalingen, hoogtemeters, liftritten, skitijd, routes en (optioneel) maximale snelheid. Neem de getallen over uit het dagoverzicht van **Slopes** of **Skiline**. Beheerders kunnen alles corrigeren (Beheer → Skistatistieken).

> Waarom geen automatische koppeling? Slopes en Skiline bieden **geen openbare API** waarmee een andere app gegevens mag ophalen. Slopes kan alleen losse bestanden exporteren (Slopes-backup, KMZ of GPX met GPS-sporen), en Skiline werkt via je skipasnummer op hun eigen site/app. Een automatische koppeling zou dus niet betrouwbaar of toegestaan zijn; daarom is gekozen voor snelle handmatige invoer.

### Laatste avond — Finaleavond / Awardshow
1. Beheer → **Finale & instellingen → Finaleavond activeren**. Iedereen krijgt een banner in de app.
2. Sluit een laptop aan op de tv (HDMI) of deel je scherm, open de app, log in en ga naar **Meer → Finaleavond** (of `/finale`). Klik op het vierkantje rechtsboven voor volledig scherm.
3. Bladeren met **→ / spatiebalk** of de knoppen: groepsstatistieken → winnaars per categorie → meest gelikete foto's → beste voorspeller → persoonlijke overzichten → eindklassement → podium → **grote winnaar** 🎉.
   Als beheerder kun je de Awardshow vooraf al bekijken (voorvertoning).

### Uitgaven
Iedereen kan uitgaven toevoegen (wie betaalde, voor wie). Wijzigen/verwijderen kan door wie de uitgave invoerde en door beheerders. Tabblad **Wie betaalt wie** berekent de eindafrekening met zo min mogelijk overboekingen; met *Eindafrekening kopiëren* plak je hem in WhatsApp.

### Export
Beheer → **Export**: volledige back-up (JSON), eindklassement als CSV (opent in Excel) of losse tabellen. Doe dit na de vakantie voor de herinnering.

---

### Ochtendvragen, uitspraken en domme dingen
- **Ochtendvragen**: vanaf dag 2 staan elke ochtend dezelfde vragen over de avond ervoor klaar. Invullen kan tot 12:00 uur (Oostenrijkse tijd); daarna ziet iedereen de uitslag. Wie wat koos blijft geheim. Geen punten, puur voor de lol. Vragen en eindtijd aanpassen: **Beheer → Ochtendvragen**.
- **Uitspraken**: iedereen kan een uitspraak noteren en liken. De top 3 komt terug op de finaleavond.
- **Domme dingen**: iedereen zet acties op de lijst. Op de laatste avond: **Beheer → Finale & instellingen → Domme dingen — eindstemming** → *Stemming openen*. Iedereen heeft één anonieme stem (niet op een eigen item, wel op iets wat jij zelf deed). Daarna *Sluiten* en *Publiceren*: de uitslag verschijnt in de app en op de finaleavond.

### Spellen: opdrachten, bingo, duels, drankjes en boetepot
- **Dagopdrachten**: voor elke vakantiedag staat er al een opdracht klaar (aan te passen via **Beheer → Spellen & meldingen**). Een opdracht wordt pas op zijn dag zichtbaar. Deelnemers leveren in met een foto; jij keurt goed op de pagina Dagopdrachten. Goedgekeurd = punten (standaard 3).
- **Vakantiebingo**: iedereen krijgt een eigen 4x4-kaart. Afstrepen kan alleen tijdens de vakantie. Eerste drie met een volle rij: 5/3/1 punten, eerste drie met een volle kaart: 10/6/3. Vakjes beheren en kaarten opnieuw schudden via Beheer → Spellen & meldingen.
- **Duels**: iemand daagt een ander uit met een inzet van 1–5 punten. Na acceptatie stemt de rest van de groep; een van de duellisten (of jij) rondt af. Winnaar +inzet, verliezer −inzet.
- **Drankjesteller**: puur voor de lol, telt niet mee voor het klassement. Een avond loopt tot 06:00.
- **Boetepot**: iedereen kan boetes uitdelen; jij markeert wie betaald heeft. Boetesoorten pas je aan via Beheer → Spellen & meldingen.
- **Weer**: het dashboard toont de temperatuur in Mayrhofen (Open-Meteo).
- **Wrapped**: op de laatste dag krijgt iedereen een persoonlijk weekoverzicht (Meer → Jouw week), te delen als afbeelding.

### Pushmeldingen
- Iedereen zet meldingen zelf aan via het dashboard of **Meer**. Op een iPhone moet de app eerst op het beginscherm staan (iOS 16.4 of nieuwer).
- Meldingen gaan uit bij: stemronde open, uitslag, mededeling, ochtendvragen (dagelijks 08:00), opdracht van de dag (08:00), duels, boetes, bingo's en nieuwe domme dingen.
- Testen: Beheer → Spellen & meldingen → Test.
- Techniek: de database stuurt via pg_net een bericht naar `/api/push` op Vercel (Vercel-variabelen `VITE_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `PUSH_SECRET`). Het adres en geheim staan in de tabel `private.push_config`.

### Reisinfo, pistes, kaart, prestaties, rad en duo's
- **Reisinfo** (Meer → Reisinfo): als beheerder pas je de blokken direct op de pagina aan (potloodje). Vul in elk geval het adres en het wifi-wachtwoord van het verblijf in.
- **Pistes & condities**: live liften en pistes (dezelfde bron als de officiële skikaart van Mayrhofen), sneeuwhoogte op ±2000 m en het lawinebulletin van Tirol. Wordt elke 15 minuten ververst.
- **Kaart**: iedereen kan vrijwillig 30 min, 1 uur of 3 uur zijn locatie delen (alleen bijgewerkt zolang de app openstaat) en favoriete plekken (hutten, pistes, bars, verzamelpunten) toevoegen en liken.
- **GPX-import**: bij Ski invoeren kun je een GPX-bestand uit Slopes, Ski Tracks, Strava of Garmin inlezen; km, hoogtemeters, afdalingen en liften worden automatisch ingevuld.
- **Prestaties**: 16 badges die automatisch worden behaald.
- **Challengerad**: opdrachten beheren via Beheer → Spellen & meldingen. De server kiest de uitkomst.
- **Duo-opdrachten**: elke ochtend om 08:00 automatisch nieuwe duo's met een opdracht (lijst in Beheer → Spellen & meldingen). Jij keurt inzendingen goed op de pagina Duo-opdrachten (2 punten per persoon). Je kunt ook handmatig (opnieuw) indelen.

## Huidige installatie
- Website: **https://mayrhofen-winter-games-2027.vercel.app**
- Supabase-project: **Mayrhofen** (Frankfurt)
- 12 deelnemers op alfabetische volgorde; **Faissal** (deelnemer 1) is beheerder. Pincodes staan in `pincodes.txt` en in de app onder Beheer → Deelnemers.
- Vercel is (nog) niet automatisch gekoppeld aan GitHub. Wil je dat elke wijziging in de repository automatisch online komt? Installeer dan de [Vercel GitHub-app](https://github.com/apps/vercel) op deze repository en koppel hem bij Vercel → Project → Settings → Git.

## Problemen oplossen

| Probleem | Oplossing |
|---|---|
| "Bijna klaar ⚙️ — niet gekoppeld aan de database" | Environment variables ontbreken in Vercel. Voeg ze toe en kies *Deployments → … → Redeploy*. |
| "Geen sessie" of inloggen blijft hangen | Staat *Allow anonymous sign-ins* aan (stap 3)? |
| Iemand is zijn pincode vergeten | Beheer → Deelnemers → sleutel-icoon → nieuwe pincode doorsturen. |
| "Te veel foute pogingen" | 10 minuten wachten, of beheerder reset de pincode. |
| App toont oude versie | App helemaal sluiten en opnieuw openen; updates worden automatisch geladen. |
| Kan de deelnemerslijst niet laden | Supabase-project gepauzeerd? → Restore (zie stap 7). |

## Voor technici
- Frontend: React 19 + TypeScript + Tailwind CSS 4 + Vite, PWA via `vite-plugin-pwa`.
- Backend: Supabase (Postgres, Row Level Security, Realtime, Storage). Alle regels (wie mag wat, deadlines, stemmen, puntentelling) zitten in de database, niet in de frontend.
- Lokaal draaien: `npx supabase start`, `npx supabase db reset`, `.env.local` met de lokale URL/key, `npm run dev`.
- Beveiligings- en functietests: `SUPABASE_ANON_KEY=<lokale anon key> npm run test:e2e` (68 controles).
