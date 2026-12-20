# PicFinder för iPhone

## Kostnadsfritt test

Öppna [PicFinder i Safari](https://gustavellung-cpu.github.io/pic.finder/). Välj Dela → Lägg till på hemskärmen. Om alternativet Öppna som webbapp visas, aktivera det. Öppna sedan appikonen innan du importerar foton. Den fristående webbappen kan ha ett eget bibliotek.

Använd Välj bilder för att välja foton via iOS. Den första analysen hämtar cirka 19 MB modellfiler, inga betalda modell-API:er används. Bilderna lagras lokalt i IndexedDB och kopieras inte till GitHub. Sparade bilder och analyser kan försvinna om webbplatsdata rensas. Behåll originalen och exportera en kopia före byte av enhet. Appskalet sparas separat för öppning offline efter en första anslutning.

## Bygg i GitHub Actions från Windows

Arbetsflödet iPhone simulator kör Xcode på en macOS-runner. Starta det i Actions på main eller låt det köras när de byggda filerna i docs ändras. Simulatorns app och skärmbild är separata artefakter. Simulatorfilen går bara att använda på en Mac med iOS-simulator.

Kör npm ci och npm run pages i repots rot före en ändring av webbappen. Checka in uppdaterade docs och ikonen i ios/phone. I ios/phone skapar npm ci och node prepare.mjs ett nytt Capacitor-projekt från de byggda filerna på en Mac med Xcode 26. Det äldre fristående Info.plist i ios/ används inte. WKWebView öppnar systemets bildväljare genom ett bildfält med flerval och får tillgång till användarens val. iPhone-bygget har ingen åtkomst till API-nycklar och använder samma lokala sökning som Pages.

## Distribution

För TestFlight och App Store behövs Apple Developer Program, registrerat app-ID, appost i App Store Connect och signering. Kontrollera tillgänglighet för det föreslagna app-ID:t com.picfinder.ios innan registrering. Använd aldrig en simulatorfil för distribution. Lägg aldrig certifikat, profiler eller nycklar i git. Simulatorbygget skickar ingenting till Apple för granskning.
