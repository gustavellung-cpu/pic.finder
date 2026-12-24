#!/bin/bash
set -euo pipefail
mkdir -p evidence
app=DerivedData/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl bootstatus "$DEVICE" -b
xcrun simctl install "$DEVICE" "$app"
# Grant permission only to this simulator build. Never touch a real photo library.
xcrun simctl privacy "$DEVICE" grant photos com.picfinder.ios
xcrun simctl addmedia "$DEVICE" ios/App/App/public/test-assets/P{0,1,2,3,4}.jpg
storage=$(xcrun simctl get_app_container "$DEVICE" com.picfinder.ios data)
echo "Launching installed com.picfinder.ios"
launch=$(xcrun simctl launch "$DEVICE" com.picfinder.ios)
echo "$launch"
python3 -u search-test/watch.py "$storage/Documents" "${launch##* }"
