# PicFinder för mobil och dator

Se [Android-appen och bildsökningen](android/README.md) för APK-bygge, lokal sökning och valfri bildanalys med GPT-6.3 Astra.

## Kör lokalt i PowerShell

Använd Node.js 24 eller 26 med npm. Kör följande i projektmappen.

~~~powershell
npm.cmd ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd run dev
~~~

Öppna http://127.0.0.1:3000. Import och lokal sökning går att använda utan OpenAI. Lokal AI är förvald vid varje sidladdning. Ändra .env i en lokal editor och starta om servern efter ändringar. Vite i utvecklingsläge är avsett för den egna datorn.

| Servervariabel | Värde |
| --- | --- |
| OPENAI_API_KEY | Projektets OpenAI-nyckel med åtkomst till Responses och Embeddings. Lämna tom för lokal körning utan AI. |
| Modellnivå | Lokal AI är förvald. Webbappens molnfunktioner använder gpt-6.3-astra med xhigh. I Android 1.3 använder bildanalys och frågetolkning Persistent eller xhigh. Omrankningen har alltid nivån xhigh. |
| APP_URL | I produktion webbappens exakta HTTPS-ursprung utan avslutande snedstreck. |
| AI_ACCESS_CODE | Separat slumpad åtkomstkod till AI för betrodda användare, minst 24 tecken i produktion. Skriv endast den koden i appens AI-dialog. |
| OWNER_ADMIN_PASSCODE | Separat långt, slumpat ägarlösenord, minst 16 tecken i produktion. Kontrolleras av servern. |
| SESSION_SIGNING_SECRET | Stabil slumpad serverhemlighet med minst 24 tecken. Byte bryter kopplingen mellan befintliga Stripe-köp och webbläsarkakor. |
| STRIPE_PAYMENT_LINK_URL | Behåll den aktiva månadslänken på buy.stripe.com. |
| STRIPE_PRO_PAYMENT_LINK_ID / STRIPE_PRO_PRICE_ID | Ange motsvarande plink- och pris-ID för 69 SEK per månad. |
| STRIPE_READ_KEY | Begränsad läsnyckel för Checkout Sessions, Payment Links, Prices och Subscriptions. Skrivåtkomst behövs inte. |
| STRIPE_WEBHOOK_SECRET | Signeringshemligheten för just den här serverns webhook. |
| PRO_CHECKOUT_ENABLED | Låt stå på false i produktion tills AI, webhook, pris och återställning är verifierade. Slå därefter på med true. |

Använd lösenordshanterare för nya koder. Lägg aldrig serverhemligheter i VITE_*, statiska filer, klientkod eller Git. Kopiera inte tomma exempelvärden över befintlig driftkonfiguration.

## Drift och GitHub Pages

Kör npm ci med utvecklingsberoenden och npm run build på en Node-värd. Sätt NODE_ENV=production, APP_URL och servervariablerna i värdens hemlighetshantering. Starta med npm start bakom HTTPS. Standardport är 3000. På Render Free används Stripe som beständig källa för Pro. SQLite och administratörens lokala översikt är tillfälliga. Kontrollera /v1/health och prova en bild. hasApiKey visar endast att en nyckel finns.

GitHub Pages visar det lokala biblioteket från main, katalogen docs. npm run pages bygger om denna version. Analys och sökning körs på enheten. I den lokala versionen kan du exportera ditt bibliotek som JSON. Behandla exporten som privata foton.

Express serverar hela appen med dist, /v1 och /api på samma ursprung. render.yaml är en förberedd testkonfiguration för Render. Gratisinstansen har tillfällig disk. Gratisgränser och lokala inställningar kan återställas vid omstart. Använd Stripe Dashboard som intäktskälla. Sätt OPENAI_API_KEY i servervärdens privata miljö. APP_URL hämtas från RENDER_EXTERNAL_URL om inget annat angetts. För att låta Pages öppna serverappen efter verifierad drift kör du node pages.mjs följt av serverns exakta HTTPS-ursprung och committar docs/index.html. Exportera lokala bibliotek först.

IndexedDB tillhör webbläsaren och ursprunget. Exportera biblioteket före adressbyte och importera säkerhetskopian på den nya adressen. Gamla vektorer kräver ny indexering.

## Lokal AI utan API-krediter

Både webbappen och GitHub Pages använder samma lokala sökning. Vid första importen hämtar webbläsaren ungefär 32 MB från jsDelivr och Google. PicFinder kontrollerar filerna med SHA-256 och försöker spara dem i webbläsarens cache. MediaPipe jämför EfficientDet-Lite0 och EfficientDet-Lite2 på enheten och använder även EfficientNet-Lite0 för att beskriva motiv och miljöer när den finns tillgänglig. Bilder och sökfrågor skickas inte till OpenAI i lokalt läge. MediaPipe innehåller [statistikinsamling](https://developers.google.com/edge/mediapipe/solutions/privacy). PicFinder begränsar den versionens egna `fetch`-anrop till lokala blobbar i både appvyn och analystråden. Själva modelldata hämtas av PicFinder separat.

Objektdetektorn söker efter 80 typer av föremål i hela bilden och i överlappande utsnitt. Version 5 jämför även motivens placering med en spegelvänd vy, kontrollerar bildkanterna och slår ihop överlappande träffar. Vid osäkerhet visas ett minsta antal. ”Gruppbild” och ”ett gäng” betyder minst tre personer. ”Fyra personer varav två syns delvis” söker ett bestämt antal och en delmängd. Appen uppdaterar äldre lokala analyser en gång och behåller egna beskrivningar. Bildklassificeringen lägger till sökord utan att ändra personantalet. Ett angivet antal i en egen beskrivning, som ”fyra personer”, kan rätta antalet för hela bilden. Färger, antal och lägen är uppskattningar. En person nära bildkanten kan vara delvis synlig. En person som är skymd mitt i bilden kan missas. Sökningen kan använda befintlig OCR-text och egna namn. Modellen läser inte ny text eller identifierar personer. Om hämtningen misslyckas fungerar filnamn, datum och egna etiketter fortfarande. Tryck på Försök igen för att hämta modellen på nytt.

På Render kan OpenAI väljas separat för en session i Inställningar om servern har API-krediter. De anropen kan medföra kostnader. Pro-kassan styrs fortfarande separat av PRO_CHECKOUT_ENABLED. GitHub Pages kör endast lokal sökning. Bibliotek och analysresultat lagras per webbläsare och adress.

## Söka i biblioteket

Välj **Tillåt alla bilder** på startsidan. I den installerade Android- eller iPhone-appen väljer du full åtkomst i systemdialogen. Har du bara godkänt ett urval kan du ändra det via samma knapp. Ge bara åtkomst till de bilder du vill att appen läser. I [webbtestet](https://picfinder-gfiq.onrender.com/test/) och [på GitHub Pages](https://gustavellung-cpu.github.io/pic.finder/) väljer du en mapp med undermappar eller flera foton. Safari får inte automatisk åtkomst till kamerarullen när du lägger webbappen på hemskärmen.

Sök i **Bibliotek** för att ta med samtliga importerade bilder, även de som visas först när du trycker på **Visa fler**. Från Favoriter, ett enskilt album eller en förfinad sökning går det att bredda med **Sök i hela biblioteket**. Skriv ”hela biblioteket” för att ta bort avgränsningen. Du kan också söka med till exempel ”sök i hela biblioteket efter en blå buss”.

* ”Vi fyra”, ”alla fyra på samma kort” och ”en grupp på fyra” avser samma antal.
* ”Gänget” och ”gruppbild” tar även med större grupper. ”Två av oss är bara med till hälften” avser antalet delvis synliga.
* ”Hund eller katt” kan hitta två olika bilder. ”Hund och katt” kräver båda i samma bild. ”Vovven men inga personer” tar bort bilder med människor.
* Öppna en bild och tryck på **Fler sätt att hitta bilden** eller **Så förstår AI:n bilden**. Välj ett förslag för att söka lokalt i hela biblioteket. I bilddetaljer kan du också spara flera egna beskrivningar på olika rader.

Pröva ”hund med gul tulpan”, ”katt med gröna ögon”, ”svart bil utan snö” eller ”Buster juli 2026”. Använd citattecken runt en sammanhängande fras i titel eller läsbar text, till exempel "CVC-911". Sökningen tar hänsyn till antal, färg och placering när de finns i bildanalysen. AI kan föreslå liknande motiv när det saknas fullständiga träffar.

Lokal sökning använder sparade bildanalyser och den information som redan finns på enheten. En bild som saknar analys kan sökas på exempelvis filnamn, datum och egna etiketter. Om OpenAI svarar med 429 eller ett serverfel visar galleriet lokala träffar och anropet räknas inte av från dagens fria AI-sökningar.

## Granskning

Utgångspunkt är main 9328c63 med 14 commits och en fjärrgren. Äldre HTML-, Swift- och zip-versioner finns i Git-historiken. Taggjämförelsen kommer från repots arkiv. Den bifogade simulatorn från 4 december kompletterar med React, IndexedDB, server och betalningar. Leveransen är en webbapp med mobilvy. Plattformsexemplen är inga färdigbyggda native-appar.

* Mönstersökning i nåbara Git-objekt, arkiv och bifogat material visade platshållare och syntetiska teststrängar. Inga bekräftade skarpa nycklar. GitHub visade inga Actions-hemligheter i repot eller miljöerna vid granskningen. Om en riktig nyckel upptäcks, spärra och rotera den hos utfärdaren direkt och granska användningshistoriken.
* Webbappens server använder gpt-6.3-astra med Responses, strikt JSON-schema för strukturerade svar och store=false. Text-embedding-3-large vektoriserar beskrivningar och frågor. Bildsökning använder först en beskrivning. Webbappen skalar bilder till högst 768 pixlar. Den separata bildanalysen i Android använder upp till 2 048 pixlar på längsta sidan. Båda tar bort kamerametadata. Sökning och frågor kan skicka metadata, OCR och chattkontext. Servern har tillfällig minnescache. Samma fil identifieras lokalt med SHA-256. Behåll IndexedDB för återanvändning.
* Det tidigare demolösenordet skyddade inte AI. Produktion kräver nu separat AI-kod och ägarlösenord. Servern begränsar anrop och tillåter endast extern bildhämtning från images.unsplash.com utan omdirigeringar. En delad kod passar en betrodd grupp. Servern kontrollerar Pro. SQLite räknar gratisanrop. En HttpOnly-kaka identifierar webbläsaren. Kvoten är två AI-sökningar per nätverksadress och UTC-dygn. Delade nätverk delar kvot. Lokal sökning är fri. En engångsbiljett låter samma sökning rangordnas utan dubbelt avdrag. Dokumentvektorer undantas bara med serverbevis eller för fördefinierade exempel.
* Starta prenumerationen från PicFinder i samma webbläsare som kunden ska använda. Servern skickar ett anonymt referens-ID med Stripe-länken. Länken öppnas i en separat flik. Enbart köp med rätt referens kan aktivera Pro. Dela inte den råa länken med kunder.
* Koppla Stripe till /api/payments/webhook för checkout.session.completed, checkout.session.async_payment_succeeded, invoice.paid och customer.subscription.deleted. Servern verifierar signaturen på rådata. En webhook utlöser en ny kontroll av Stripe-status vid nästa anrop. Giltiga beslut cachas högst fem minuter.
* Stripe bevarar betalningen och abonnemanget. Webbläsaren har en HttpOnly-kaka och ett signerat sökkvitto. Vid omstart hämtar servern den exakta sessionen eller letar efter en betald session från köpstarten och två dygn framåt. Kontroll omfattar bland annat referens, betallänk, belopp, valuta, pris-ID, aktiv prenumeration och periodslut. Pro ger AI-åtkomst utan den delade testkoden.
* Raderade kakor, byte av webbläsare och byte av signeringshemlighet kräver manuell återställning. Återbetalningar som inte avslutar abonnemanget måste hanteras separat. Stripes läsnyckel ska ligga i STRIPE_READ_KEY. STRIPE_SECRET_KEY används inte för denna lösning.
* Kör npm test, npm run lint, npm run build och npm run test:integration med Node 24 eller senare. Integrationstesterna använder lokala HTTP-anrop, påhittade betalningsuppgifter och simulerade leverantörssvar. Testa även i Stripe-sandbox före öppning av kassan.

## Tester

För att kontrollera träffar använder [testverktyget](tools/check-local-search.mjs) Playwright, lokala modellfiler, testbilder och en fil med facit. Inga användarfoton ingår i repot. Följande kommandon jämför sökningen med ett lokalt inläst testbibliotek.

~~~sh
node tools/check-local-search.mjs <bildmapp> <modellmapp> webkit
node tools/check-local-search.mjs <bildmapp> <modellmapp> chromium
node --import tsx tools/check-paraphrases.mjs <analyser.json> <truth.json> --strict
node --import tsx tools/bench-preview.mjs <analyser.json> <cases.json> 10000
~~~

Ange webbläsarens sökväg i `PF_BROWSER` om Playwright saknar egen webbläsare. `cases.json` innehåller en lista av frågor med `q`, `group` och `expected` (filnamn utan filändelse). Den första kontrollen använder sidans riktiga import och lokala modeller efter `npm run build`. För återspelning innehåller `analyser.json` en lista med `title`, `analysis`, `width` och `height`. `truth.json` använder samma bildnamn som nycklar och `objects` med klassindex och normaliserade koordinater [klass, mitt-x, mitt-y, bredd, höjd] i COCO-ordning. Likvärdiga formuleringar kan ge identiska resultat även om detektorn har missat ett motiv. Tidsmätningen upprepar bildbeskrivningarna till vald storlek och jämför exakt vilka träffar och poäng som returneras med och utan ordindex.

Kör npm run lint, npm test och npm run build, därefter node smoke.mjs i en ren testkopia utan .env eller betalningsdata. Testet startar tillfälligt servern på port 39528.

1. Välj två kamerabilder via Safari och en fil från datorn. Ladda om och kontrollera att bilderna finns kvar.
2. Godkänn AI-analys, kontrollera titel, taggar, OCR och album. Ladda om och kontrollera att färdiga bilder inte analyseras igen.
3. Sök med en beskrivning som ”hunden på stranden”. Jämför med offline och kontrollera att appen fungerar utan nyckel.
4. Öppna två foton, välj Namn och skriv samma namn. Kontrollera gruppen efter omladdning.
5. Importera samma fil två gånger. Kontrollera dubblettgruppen och granska förslaget innan du slår ihop bilder.
6. Kör en isolerad utvecklingsserver med Stripe-sandbox och testwebhook. Produktionsservern avvisar testhändelser. Verifiera avbrutet och slutfört köp, serververifiering, Pro-status och Google Pay på kompatibel enhet. Gör inga skarpa köp i testet.
7. Kontrollera att fel ägarlösenord nekas, att intäkter kräver inloggning och att enbart AI-koden inte ger administratörsåtkomst.
