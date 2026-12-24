# PicFinder för iPhone

## Automatisk analys i den installerade iOS-appen

1. Öppna den signerade iPhone-appen. Under Kamerarulle trycker du på **Aktivera**. Ingen systemfråga visas före det valet.
2. Ge full åtkomst för automatisk analys av alla synliga foton i Bilder, eller begränsa åtkomsten till ett urval. Videor och gömda bilder ingår inte. Om åtkomsten nekades finns **Ändra bildåtkomst**.
3. Håll PicFinder öppen under den första genomgången. När appen öppnas igen fortsätter den med nya och ändrade bilder. Den kräver ingen ständig bakgrundskörning.
4. Kamerarullens inställningar låter dig pausa, uppdatera, ändra åtkomst och välja om förhandsbilder får hämtas från iCloud. Hämtning är avstängd från början och kan använda mobildata om du slår på den. En otillgänglig bild blockeras inte permanent utan provas igen vid nästa uppdatering.

PhotoKit läser tillåtna foton i grupper om högst 100. PicFinder analyserar en förhandsbild i taget med lokalt paketerade modeller. Appen lagrar identifierare, versionsuppgifter, analys och egna anteckningar i en separat lokal databas. Den sparar inga bildkopior av automatiskt lästa foton i databasen. Originalen ändras inte. Välj **Koppla från och rensa sökdata** för att rensa denna databas. Ändra även iOS-behörigheten i Inställningar om du vill återkalla den. Manuellt importerade kopior hanteras separat, även vid export.

## Kostnadsfritt test i Safari

Öppna [PicFinder i Safari](https://gustavellung-cpu.github.io/pic.finder/). Välj Dela → Lägg till på hemskärmen. Om alternativet Öppna som webbapp visas, aktivera det. Öppna sedan appikonen innan du importerar foton. Den fristående webbappen kan ha ett eget bibliotek.

Webbappen har bara tillgång till foton som du väljer manuellt via iOS. Den första analysen hämtar cirka 25 MB modellfiler. Inga betalda modell-API:er används. Bilderna lagras lokalt i IndexedDB och kopieras inte till GitHub. Sparade bilder och analyser kan försvinna om webbplatsdata rensas. Behåll originalen och exportera en kopia före byte av enhet. Appskalet sparas separat för öppning offline efter en första anslutning.

## Bygg i GitHub Actions från Windows

Arbetsflödet iPhone simulator kör Xcode på en macOS-runner. Starta det i Actions på main eller låt det köras när de byggda filerna i docs ändras. Simulatorns app och skärmbild är separata artefakter. Simulatorfilen går bara att använda på en Mac med iOS-simulator.

Kör `npm ci` i repots rot. Kör sedan `npm ci` och `node prepare.mjs` i `ios/phone` på en Mac med Xcode 26. Bygget använder en separat iOS-startpunkt, lägger till PhotoKit i den genererade SceneDelegate och verifierar modellfilernas SHA-256 innan de paketeras. Det äldre fristående Info.plist i ios/ används inte. Inga API-nycklar ingår.

Arbetsflödet `iphone-local-search.yml` använder en ny simulator och offentliga exempelbilder. Endast simulatorn får förhandsgodkänd åtkomst. Den första inläsningen följs av en ny bild via simctl och kontroller av återanvänd analys och sökresultat. Kör `node --import tsx --test src/services/cameraRoll.test.ts` från roten för lokala kontroller utan Xcode.

## Distribution

Arbetsflödet `iphone-device.yml` bygger en osignerad arm64-IPA med medföljande kontrollsumma. Filen måste signeras och provisioneras för telefonen innan den går att installera. Den innehåller inga testbilder och inget testskript.

För TestFlight och App Store behövs Apple Developer Program, registrerat app-ID, appost i App Store Connect och signering. Kontrollera tillgänglighet för det föreslagna app-ID:t com.picfinder.ios innan registrering. Använd aldrig en simulatorfil för distribution. Lägg aldrig certifikat, profiler eller nycklar i git. Simulatorbygget skickar ingenting till Apple för granskning.
