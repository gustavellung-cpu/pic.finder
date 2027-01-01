# PicFinder för Android 1.3

Den byggbara Android-appen finns i `app/`. Den äldre fristående skissen i `PicFinder.kt` är inte en del av APK:n.

## Bygg från repots rot

Använd Node 24, JDK 17, Android SDK 36 med Build Tools 35.0.0 och Gradle 8.11.1. Ange SDK-sökvägen via ANDROID_HOME eller android/local.properties. Du kan också öppna android/ i Android Studio.

```sh
npm ci --include=dev --ignore-scripts
npm run lint
npm test
npm run android
gradle -p android :app:assembleDebug
```

Debugfilen hamnar i `android/app/build/outputs/apk/debug/app-debug.apk`. GitHub Actions bygger Android-gränssnittet från `src/AndroidLibrary.tsx` till `android/build/web` före Gradle. Kör `npm run android` på nytt efter ändringar i webbgränssnittet och efter Gradle clean. För distribution behövs separat signering med en stabil nyckel. Förvara nycklar utanför repot. Debugsigneringen kan skilja sig mellan byggen. Avinstallation raderar appens lokala data.

## Startskärm och visning

Testappen använder ett midnattsblått tema med tre stjärnor. Tryck på skärmen för att hoppa över den 1,8 sekunder långa introduktionen. Den visas en gång per session och utelämnas när minskad rörelse är aktiv. Under **Inställningar** kan du byta till ljust läge.

Tryck på statusen vid logotypen för att öppna AI-inställningarna. Välj ett sökförslag eller skriv en egen beskrivning. Ett AI-märke på en miniatyr betyder att beskrivningen finns sparad. I den vanliga rutnätsvyn sammanfattar träffkortet vad som matchar. Vid lokal sökning visas exempelvis ”4 personer, 2 syns delvis · Buss”. Egna anteckningar och text från dokument återges inte på de lokala träffkorten. Öppna en bild för att se fler sätt att söka. Svep åt sidan för att byta bild eller dra nedåt för att stänga.

## Testa utan Android-telefon

[Öppna webbtestet i Safari eller Chrome](https://picfinder-gfiq.onrender.com/test/). Tryck på **Tillåt alla bilder**. I webbläsaren öppnar du då importguiden. Välj en mapp med undermappar om webbläsaren stöder det eller flera enskilda foton och vänta på lokal analys. Automatisk åtkomst till kamerarullen kräver mobilappen. Första gången hämtas körmiljö och modeller på cirka 32 MB. När analysen är klar kan du söka på exempelvis ”gruppbild”, ”ett gäng personer” eller ”buss med fyra personer varav två bara syns delvis”. På iPhone visar **Spara på hemskärmen** hur du installerar webbappen med Safari. Öppna sedan appen från hemskärmen innan du väljer bilder.

Under **Bilddetaljer → Egna beskrivningar** kan du skriva flera ledtrådar på egna rader, exempelvis ”På utflykt med laget” och ”En onsdag vid busstationen”. Sök sedan på ”utflykt onsdag”. Vill du hitta flera motiv kan du söka på ”hund eller katt”. Med ”hund och katt” ska båda finnas på samma bild.

Webbtestet har ett eget bibliotek i webbläsaren. Det saknar automatisk kamerarullesynk, molnanrop och kassa. Enskilda foton kan tas bort från kopian i bilddetaljerna. `npm run build` bygger både webbappen och `dist/test/`. APK:n byggs separat med `npm run android`.

## Bildåtkomst och synk

Använd Android 10 eller senare och en uppdaterad Android System WebView. Android-appen, GitHub Pages och Render har separata bibliotek.

* Tryck på **Tillåt alla bilder** och välj full åtkomst i Androids dialog. På Android 14 och senare kan du också ge [åtkomst till ett urval](https://developer.android.com/about/versions/14/changes/partial-photo-video-access). Den manuella systemväljaren finns kvar under **Lägg till bilder**. I webbläsaren kan du välja flera bilder eller en mapp.
* Under **Inställningar → Bildåtkomst och synk** kan du utöka urvalet, öppna Androids behörigheter eller synka igen. Även galleriet har en synkknapp. Nya bilder upptäcks när du öppnar appen efter första synkningen.
* PicFinder läser bilder som [MediaStore](https://developer.android.com/training/data-storage/shared/media) gör tillgängliga på enheten. Privata appmappar och rent molnlagrade original kan saknas. Appen läser varken video eller ljud. Nekad eller indragen behörighet stoppar hämtning av nya bilder. Redan importerade kopior finns kvar i appen tills du tar bort dem.
* Appen sparar optimerade lokala kopior. Ta inte bort originalen med hänvisning till denna kopia. Om lagringen tar slut pausar synkningen. Frigör plats och välj **Fortsätt synka**. Exporten skriver en bild i taget till en fil som du själv väljer. Dela filen varsamt eftersom den innehåller bilderna.

## Bildanalys och sökning

**Lokal sökning** är förvald vid start. MediaPipe och modellerna för objekt och motiv hämtas första gången, cirka 32 MB. Kontrollsummorna verifieras. Befintliga analyser, egna anteckningar och AI-beskrivningar kan sökas utan API-krediter.

Med fler än 160 foton används en separat tråd för lokala sökningar. Den återanvänder indexet medan du omformulerar frågan. Bara ändrade poster skickas på nytt. Sökningen tar med foton utanför den första skärmen och förslagen i bildvisningen startar en kostnadsfri lokal sökning. Tryck på **Sök i hela biblioteket** för att lämna ett album eller gå från Favoriter till alla importerade bilder.

**Molnanalys kostar API-krediter** och kräver en separat aktivering.

1. Tryck på **Lokal AI** i sidhuvudet eller **Aktivera AI-sökning** i biblioteket. Välj analysläge och ange PicFinders åtkomstkod. Ange aldrig en API-nyckel. Koden ligger endast i minnet under sessionen.
2. Välj **Analysera … bilder** för att läsa omfattningen och bekräfta kostnaden för redan importerade bilder. Synk eller mappval startar aldrig molnanalys automatiskt. Under en aktiv AI-session analyseras manuellt valda bilder automatiskt om kön är ledig och inte pausad.
3. Två bilder i taget får en beskrivning. **Pausa** stoppar nya försändelser. Redan skickade jobb kan slutföras och kosta krediter. Vid omstart sparas kön men du behöver aktivera AI igen och välja **Återuppta**. Appen skickar inga nya jobb medan den är stängd. OpenAI kan fortsätta på redan accepterade jobb. Giltiga jobbkvitton används för att hämta resultat utan att skicka samma bild igen. Ett förlorat eller utgånget kvitto kräver ett nytt godkännande.
4. Skriv exempelvis ”person med blå keps i bakgrunden”, ”kvitto på skridskor” eller ”kväll vid havet med vänner”. Den lokala förhandsvisningen körs medan du skriver. Tryck på sökknappen för AI-rangordning av de färdiga beskrivningarna i aktuell vy. Varje AI-träff har en poäng och en svensk motivering. Med **Sök i träffarna** avgränsar du till föregående resultat. Din nya ledtråd läggs till frågan, till exempel ”med en gul hjälm”. Avsluta avgränsningen med krysset.
5. Öppna **Så förstår AI:n bilden** för att läsa beskrivningen, stämningen och andra sätt att söka. **AI-beskrivning** visar detaljer på svenska och engelska, föremål, personer, ljus, text och sökord. Äldre index fungerar också. **Analysera om med Astra 6.3** uppdaterar en bild efter bekräftelse. **Uppdatera … beskrivningar** gör motsvarande för äldre poster i biblioteket. En ny beskrivning ersätter den gamla först när den har validerats och sparats. AI kan misstolka antal, små detaljer och text.
6. Välj **Astra → Byt till lokal sökning** för att avsluta sessionen.

## API och lagring

WebView tillåter HTTPS till fem fasta vägar under `https://picfinder-gfiq.onrender.com/v1/photos/`. Servern kräver befintlig `AI_ACCESS_CODE` via Authorization. OpenAI-nyckeln används bara på servern. Betalning sker inte i APK:n.

| POST | Innehåll | Svar |
| --- | --- | --- |
| `session` | `v: 3` och `mode` | Modell, läge, version och `rank_effort` utan generering |
| `describe` | Version, läge, slumpmässigt ID och JPEG utan kamerametadata, högst 2 048 px | Bild-ID och nio validerade perspektiv eller signerat jobbkvitto |
| `match` | Version, läge och fråga | Tolkning med synonymer, negationer och textfokus samt ett signerat engångstillstånd, alternativt jobbkvitto |
| `rank` | Version, läge, fråga, tolkning, engångstillstånd och utvalda beskrivningar inklusive OCR | Sorterade träffar med svensk motivering eller jobbkvitto |
| `result` | Signerat jobbkvitto | 202 medan jobbet pågår, 200 när det är klart, 410 för ogiltigt eller utgånget kvitto |

Samtliga modellsteg använder `gpt-6.3-astra`, Structured Outputs och `store: false`. Standardläget använder [Persistent reasoning](https://developers.openai.com/api/docs/guides/persistent-reasoning) för analys och frågetolkning med `clock` och tidsgränsen `24h`. API:t kräver att `effort` utelämnas i sådana anrop. Omrankning använder alltid `xhigh`. Välj läget `xhigh` för fast nivå i alla tre stegen. [Bakgrundsläget](https://developers.openai.com/api/docs/guides/background) innebär tillfällig lagring hos OpenAI under bearbetning och hämtning.

Varje bild analyseras separat med samma regler för synliga detaljer, alternativa uttryck och osäkra antal. PicFinder bevarar sammanhanget genom indexet i telefonen och skickar tidigare sökord igen bara vid en vald avgränsning. Appen skapar ingen bestående modellkonversation. Beskrivningarna innehåller svensk och engelsk detaljtext, 10–15 svenska vardagsfraser, situation, stämning, personer, föremål, läsbar text och 40–60 tvåspråkiga associationer. Sökningen skiljer mellan en möjlig association och ett observerat föremål.

Appen läser ett viktat ordindex från IndexedDB i en separat tråd. Den tar med hela urvalet om det ryms inom 56 beskrivningar och 640 KiB. I större bibliotek styr frågan, tolkningen, synonymer, stavningsvarianter, citat och antal vilka bilder som går vidare. Urvalet kan missa bilder. Appen visar hur många den jämförde. Poäng går från 0 till 100. Appen visar träffar från 70 efter kontroll av bland annat säkra personantal och citat.

Varje AI-sökning gör två modellanrop men räknas en gång mot sökgränsen. Servern binder engångstillståndet till frågan, läget och tolkningen. Tillståndet finns i serverprocessen, så en omstart mellan stegen kan kräva en ny sökning. Servern använder befintlig `SESSION_SIGNING_SECRET` för jobbkvitton och accepterar även protokollversion 1 och 2.

IndexedDB version 5 separerar bilddata, metadata, källversioner, analyskö, synkstatus, beskrivningar och sökindex. Befintliga beskrivningar indexeras lokalt i mindre omgångar. Varje slutförd analys uppdaterar beskrivning, index och kö i samma transaktion. Vid tillfälliga fel försöker appen hämta ett redan beställt resultat med ökande mellanrum. Oklara överföringar kräver ett aktivt val innan bilden skickas igen. Inga åtkomstkoder sparas i kön.

Bildfiler identifieras med SHA-256. Endast miniatyrer nära vyn och öppnade bilder hämtas från disk. Synkningen sparar positionen efter högst tre nya bilder och hoppar över kända versioner vid nästa start. En borttagen lokal kopia återställs inte automatiskt från samma filversion.

## Tester utan modellkostnad

`npm test` testar scheman, personantal, sökurval, behörighet, jobbkvitton och kvot med simulerade API-svar. GitHub Actions bygger debugversionen och installerar den i en Android 15-emulator. Den provar behörighetsdialogen, MediaStore, dubbletter, återkallad åtkomst, bildvisning, omstart, Androids bakåtknapp och ett kvitto med simulerat AI-svar.

Mät uppvärmt lokalt urval med `node --import tsx tools/bench-perspective.mjs 10000`. Testet använder syntetiska beskrivningar. Det redovisar starttid, urval, sammanställning och minnesanvändning separat. Tiderna beror på enhet och innehåll.

Med Chrome och Playwright installerade kan du också köra följande efter `npm run android`.

```sh
node android/tests/ui.mjs
node android/tests/motion.mjs
node android/tests/library.mjs
node android/tests/library.mjs 3001
```

Testerna använder lokala bildfiler eller syntetiska poster. De kontrollerar bland annat uppgradering av äldre bibliotek, paus, återupptagning, export, radering och sökning i stora bibliotek under pågående analys. Skärmbilder sparas under `android/build/checks`. Testerna mäter inte hur väl OpenAI tolkar nya fotografier.

`motion.mjs` provar introduktionen, små mobilskärmar, liggande läge, gester, statusindikatorer, båda färgtemana och minskad rörelse. För att prova egna testbilder kan du ange fyra lokala JPEG-sökvägar efter skriptnamnet. Alla nätverksanrop fångas upp i webbläsartesterna.

Kör `npm run pages` följt av `node android/tests/appearance.mjs` för att kontrollera nio skärmstorlekar, importguiden, knapparnas träffytor och reservbilden. Med flaggan `--webkit` körs samma kontroller i WebKit, inklusive guiden för hemskärmen. Vid behov anger du sökvägen till webbläsaren i `PF_BROWSER`.
