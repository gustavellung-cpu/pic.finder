# PicFinder iOS (Swift & SwiftUI)

Detta är källkoden till iOS-appen **PicFinder** som söker i bildbiblioteket med semantisk förståelse och hybrid-sökning (vektorer + OCR FTS5).

## Systemkrav
- **macOS** med **Xcode 15+** eller **Xcode 16/26**
- **iOS 17.0+**
- Swift 5 / Swift 6 (med Default Actor Isolation = nonisolated)

## Beroenden (Swift Package Manager)
1. Öppna ditt Xcode-projekt.
2. Gå till **File > Add Package Dependencies...**
3. Lägg till:
   ```
   https://github.com/groue/GRDB.swift.git
   ```
   Välj version `7.0.0` eller senare.

## Konfiguration (Secrets.xcconfig)
Koppla `Secrets.xcconfig` till ditt target i Xcode:
```xcconfig
PicFinderAPIBaseURL = https://ais-dev-b6a4y554w6uvarhhwhqid4-224357392013.europe-west2.run.app
PicFinderAppToken = <ange aldrig en permanent hemlighet i appen>
```

## Arkitektur
1. **PhotoKit (`PHPhotoLibraryService`)**: Hämtar bilder lokalt utan att ladda upp full upplösning.
2. **Vision OCR (`VisionOCR`)**: Läser ut text lokalt på telefonen.
3. **Backend API (`APIClient`)**: Skickar nedskalad bild (768px) utan EXIF till `/v1/analyze` och text till `/v1/embed`.
4. **GRDB / SQLite + FTS5 (`IndexDatabase`)**: Lagrar vektorer och fulltextsökning på enheten.
5. **Hybrid Ranker (`Ranker`)**: Kombinerar `0.75 * semantisk likhet + 0.25 * lexikal träff`.
