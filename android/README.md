# PicFinder för Android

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

## Använda bildsökningen

Android 10 eller senare och en uppdaterad Android System WebView behövs. Operativsystemets fotoväljare ger appen de bilder du väljer, upp till 100 i taget. Appen, GitHub Pages och Render har separata bibliotek.

**Lokal sökning** är förvald vid start. MediaPipe och modellerna för objekt och motiv hämtas första gången, cirka 25 MB. Kontrollsummorna verifieras. Befintliga analyser och AI-beskrivningar går att söka i lokalt utan API-krediter.

**AI-sökning med OpenAI** kräver uppkoppling och kan kosta API-krediter.

1. Tryck på **Aktivera AI-sökning** under sökrutan. Läs vad som skickas och använd PicFinders åtkomstkod. Ange aldrig en API-nyckel. Koden ligger endast i minnet under sessionen.
2. Tryck på **Välj bilder** eller plusknappen. Nya bilder beskrivs automatiskt en i taget. För redan importerade bilder finns knappen **Analysera … bilder**. **Stoppa** avbryter kön. En begäran som redan nått servern kan ändå medföra kostnad.
3. Beskriv bilden och tryck på sökknappen. Medan du skriver ser du en lokal förhandsvisning. Prova exempelvis ”grillar vid sjön i solnedgången” eller ”kvitto från mataffären”. I favoriter och enskilda album söks bara den aktuella gruppen igenom.
4. Öppna en träff och tryck på **AI-beskrivning**. Växla mellan svenska och engelska och granska personer, föremål, miljö, stämning, synlig text och sökord. Text och antal kan bli fel.
5. Tryck på **Astra** och sedan **Byt till lokal sökning** för att avsluta sessionen. En omstart återgår också till lokalt läge. Misslyckade analyser kräver ett nytt knapptryck.

## Protokoll och lagring

WebView tillåter HTTPS till tre fasta vägar under `https://picfinder-gfiq.onrender.com/v1/photos/`. Servern kräver befintlig `AI_ACCESS_CODE` via Authorization. OpenAI-nyckeln används bara på servern. Betalning sker inte i APK:n.

| POST | Innehåll | Svar |
| --- | --- | --- |
| `session` | Tomt JSON-objekt | Modell och nivå utan generering |
| `describe` | Lokalt ID och en JPEG-kopia på högst 1 536 pixlar längs längsta sidan, utan EXIF | Validerat objekt med nio fält och 15–30 sökord |
| `match` | Sökfråga samt ID och sparade AI-texter, inklusive OCR | Sorterad lista med ID, relevans 70–100 och svensk motivering |

Båda modellstegen använder `gpt-6.3-astra`, `xhigh`, Structured Outputs och `store: false`. Kontrollerna finns i `src/services/photoDescriptions.ts`. Android skickar hela det valda textindexet när det ryms. Vid mer än 128 bilder eller 192 KiB görs ett lokalt urval med svenska böjningar, synonymer, fraser och undantag. Urvalet kan missa bilder. Appen visar hur många som jämfördes. Sökningen använder serverns befintliga sökgräns.

Version 3 av `picfinder_library_db` lägger till `ai_descriptions` med `image_id` som nyckel. Detta motsvarar bildens `localIdentifier` i `user_assets`. SHA-256 av originalfilen förhindrar dubbelimport. En sparad beskrivning återanvänds även efter omstart. När ett foto raderas tas motsvarande beskrivning bort i samma transaktion. Biblioteksexporten gäller bilder och egna uppgifter. Den separata AI-cachen finns bara i appens lokala lagring.

## Testa utan API-kostnader

`npm test` testar också Express med en isolerad databas och simulerade modellsvar. GitHub Actions installerar debugversionen i en Android 15-emulator och testar import av ett syntetiskt kvitto, sökning, detaljpanelen, bakåtknappen och omstart. Svaren i detta test är simulerade. Testerna mäter inte modellens träffsäkerhet.

Med Chrome och Playwright installerade kan du efter `npm run android` även köra `node android/tests/ui.mjs`. Det testar bland annat migrering från version 2, omstart, radering, ett stort bibliotek, avbrott, låga poäng och mobilformat. Skärmbilder sparas under `android/build/checks`.

## Kontroll på telefon

Importera ett par foton, prova att svepa åt båda håll, dra nedåt och använd bakåtknappen. Öppna bildinformationen och skriv ett namn. Kontrollera efter omstart i flygplansläge att samma bilder och namn går att söka fram. Kontrollera även att avbrutet fotoval inte lämnar ett blockerat importläge.
