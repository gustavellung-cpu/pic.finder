# PicFinder för Android

Den byggbara Android-appen finns i `app/`. Den äldre fristående skissen i `PicFinder.kt` är inte en del av APK:n.

## Bygg från repots rot

Använd Node 24, JDK 17, Android SDK 36 med Build Tools 35.0.0 och Gradle 8.11.1. Ange SDK-sökvägen via ANDROID_HOME eller android/local.properties. Du kan också öppna android/ i Android Studio.

```sh
npm ci --include=dev --ignore-scripts
npm run lint
npm test
npm run pages
gradle -p android :app:assembleDebug
```

Debugfilen hamnar i `android/app/build/outputs/apk/debug/app-debug.apk`. GitHub Actions bygger samma APK från de incheckade filerna i `docs/`. Resultatet är en testversion. För distribution behövs en separat signering med en stabil nyckel. Förvara nycklar utanför repot.

## Lagring och analys

Android 10 eller senare och en uppdaterad Android System WebView behövs. Appen läser det lokala gränssnittet från APK:n. Operativsystemets fotoväljare skickar valda foton till appen, upp till 100 i taget. Vid första analysen hämtas MediaPipe och EfficientDet (cirka 19 MB). Kontrollsummorna verifieras innan koden och modellen används. Sökningen fungerar utan uppkoppling när analysen finns i IndexedDB. Gör en export före avinstallation eller rensning av appens lagring.

Appen, GitHub Pages och Render har separata bibliotek. APK:n använder lokal analys. Länken till Render öppnar en extern webbläsare. OpenAI och betalningar hanteras på servern och inga servernycklar ingår i APK:n.

Svaga personträffar granskas i högst två förstorade utsnitt per foto. Bildkant är en ledtråd om att en person syns delvis. Antalet är en uppskattning. Personer som inte ger någon träff alls i helbilden kan fortfarande missas. Namngrupper utgår från namn du själv lägger till, separerade med komma. Dubbletter bygger på identiska originalfiler.

## Kontroll på telefon

Importera ett par foton, prova att svepa åt båda håll, dra nedåt och använd bakåtknappen. Öppna bildinformationen och skriv ett namn. Kontrollera efter omstart i flygplansläge att samma bilder och namn går att söka fram. Kontrollera även att avbrutet fotoval inte lämnar ett blockerat importläge.
