# PicFinder för mobil och dator

## Kör lokalt i PowerShell

Använd Node.js 24 eller 26 med npm. Kör följande i projektmappen.

~~~powershell
npm.cmd ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd run dev
~~~

Öppna http://127.0.0.1:3000. Import och lokal sökning går att använda utan OpenAI. Välj offline för lokal sökning. Ändra .env i en lokal editor och starta om servern efter ändringar. Vite i utvecklingsläge är avsett för den egna datorn.

| Servervariabel | Värde |
| --- | --- |
| OPENAI_API_KEY | Projektets OpenAI-nyckel med åtkomst till Responses och Embeddings. Lämna tom för lokal körning utan AI. |
| OPENAI_INDEX_EFFORT / OPENAI_SEARCH_EFFORT | low respektive medium. Båda kan ställas på low eller medium. |
| APP_URL | I produktion webbappens exakta HTTPS-ursprung utan avslutande snedstreck. |
| AI_ACCESS_CODE | Separat slumpad åtkomstkod till AI för betrodda användare, minst 24 tecken i produktion. Skriv endast den koden i appens AI-dialog. |
| OWNER_ADMIN_PASSCODE | Separat långt, slumpat ägarlösenord, minst 16 tecken i produktion. Kontrolleras av servern. |
| SESSION_SIGNING_SECRET | Slumpad serverhemlighet om ägarsessioner ska överleva omstart. Utan den byts signeringsnyckeln vid start. |
| STRIPE_PAYMENT_LINK_URL | Behåll befintlig Stripe-länk exakt. Behåll även övriga Stripe- och Google Pay-värden på servern. |

Använd lösenordshanterare för nya koder. Lägg aldrig serverhemligheter i VITE_*, statiska filer, klientkod eller Git. Kopiera inte tomma exempelvärden över befintlig driftkonfiguration.

## Drift och GitHub Pages

Kör npm ci med utvecklingsberoenden och npm run build på en Node-värd. Sätt NODE_ENV=production, APP_URL och servervariablerna i värdens hemlighetshantering. Starta med npm start bakom HTTPS. Standardport är 3000. Bevara data/ på privat beständig disk. Använd en instans för det filbaserade betalningslagret. Kontrollera /v1/health och prova en bild. hasApiKey visar endast att en nyckel finns.

Express serverar dist, /v1 och /api på samma ursprung för att behålla betalningsflödets ursprungskontroll. GitHub Pages kan vara ingång. När servern finns, byt exempeladressen mot APP_URL i kommandot nedan. Publicera sedan docs från main under Settings → Pages → Deploy from a branch efter granskning och sammanslagning. Publicera aldrig hela reporoten. Den äldre Jekyll-kontrollen driftsätter ingen Node-server.

~~~powershell
node pages.mjs https://app.example.org
git add docs/index.html
git commit -m "Connect Pages to PicFinder"
git push
~~~

IndexedDB tillhör webbläsaren och ursprunget. Exportera biblioteket före adressbyte och importera säkerhetskopian på den nya adressen. Gamla vektorer kräver ny indexering.

## Granskning

Utgångspunkt är main 9328c63 med 14 commits och en fjärrgren. Äldre HTML-, Swift- och zip-versioner finns i Git-historiken. Taggjämförelsen kommer från repots arkiv. Den bifogade simulatorn från 4 december kompletterar med React, IndexedDB, server och betalningar. Leveransen är en webbapp med mobilvy. Plattformsexemplen är inga färdigbyggda native-appar.

* Mönstersökning i nåbara Git-objekt, arkiv och bifogat material visade platshållare och syntetiska teststrängar. Inga bekräftade skarpa nycklar. GitHub Secrets, driftsmiljön och aktiv Pages-konfiguration kunde inte verifieras. Om en riktig nyckel upptäcks, spärra och rotera den hos utfärdaren direkt och granska användningshistoriken.
* Gemini saknade användbar nyckel i underlaget. Servern använder gpt-6.3-astra med Responses, strikt JSON-schema för strukturerade svar och store=false. Text-embedding-3-large vektoriserar beskrivningar och frågor. Bildsökning använder först en beskrivning. Bilder skalas till högst 768 pixlar och metadata tas bort före OpenAI. Sökning och frågor kan skicka metadata, OCR och chattkontext. Servern har tillfällig minnescache. Samma fil identifieras lokalt med SHA-256. Behåll IndexedDB för återanvändning.
* Det tidigare demolösenordet skyddade inte AI. Produktion kräver nu separat AI-kod och ägarlösenord. Servern begränsar anrop och tillåter endast extern bildhämtning från images.unsplash.com utan omdirigeringar. En delad kod passar en betrodd grupp. Inför publikt släpp behövs användarbunden behörighet, kostnadsgränser och serverkontroll av Pro-status. Pro och sökkvot ligger nu i localStorage och kan ändras lokalt. Stripe och Google Pay har lämnats intakta.
* Inga riktiga AI-anrop eller betalningar gjordes. Testa på fysisk iPhone innan lansering. Namngrupper är manuella och utför ingen biometrisk identifiering.

## Tester

Kör npm run lint, npm test och npm run build, därefter node smoke.mjs i en ren testkopia utan .env eller betalningsdata. Testet startar tillfälligt servern på port 39528.

1. Välj två kamerabilder via Safari och en fil från datorn. Ladda om och kontrollera att bilderna finns kvar.
2. Godkänn AI-analys, kontrollera titel, taggar, OCR och album. Ladda om och kontrollera att färdiga bilder inte analyseras igen.
3. Sök med en beskrivning som ”hunden på stranden”. Jämför med offline och kontrollera att appen fungerar utan nyckel.
4. Öppna två foton, välj Namn och skriv samma namn. Kontrollera gruppen efter omladdning.
5. Importera samma fil två gånger. Kontrollera dubblettgruppen och granska förslaget innan du slår ihop bilder.
6. Använd separat Stripe-testmiljö med testlänk. Verifiera avbrutet och slutfört köp, serververifiering, Pro-status och Google Pay på kompatibel enhet. Gör inga skarpa köp i testet.
7. Kontrollera att fel ägarlösenord nekas, att intäkter kräver inloggning och att enbart AI-koden inte ger administratörsåtkomst.
