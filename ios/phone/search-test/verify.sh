#!/bin/bash
set -euo pipefail
mkdir -p evidence
app=DerivedData/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl bootstatus "$DEVICE" -b
xcrun simctl install "$DEVICE" "$app"
xcrun simctl launch "$DEVICE" com.picfinder.ios
storage=$(xcrun simctl get_app_container "$DEVICE" com.picfinder.ios data)
path="$storage/Documents/search.json"
prev=""
for attempt in {1..430}; do
  sleep 1
  if [[ ! -s "$path" ]]; then continue; fi
  cp "$path" evidence/report.json
  phase=$(python3 -c 'import json;print(json.load(open("evidence/report.json"))["phase"])')
  if [[ "$phase" == "$prev" ]]; then continue; fi
  prev="$phase"
  echo "PicFinder $phase"
  case "$phase" in
    gallery|results|passed|failed)
      xcrun simctl io "$DEVICE" screenshot "evidence/$phase.png" || true
      ;;
  esac
  if [[ "$phase" == passed || "$phase" == failed ]]; then
    cat evidence/report.json
    echo
    [[ "$phase" == passed ]] && exit 0
    exit 1
  fi
done
xcrun simctl io "$DEVICE" screenshot evidence/timeout.png || true
if [[ -f evidence/report.json ]]; then cat evidence/report.json; fi
exit 1
