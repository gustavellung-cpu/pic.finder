#!/bin/bash
set -euo pipefail
mkdir -p evidence
xcrun simctl bootstatus "$DEVICE" -b
# The UI preflight already checked permission on the disposable simulator.
storage=$(xcrun simctl get_app_container "$DEVICE" com.picfinder.ios data)
echo "Launching installed com.picfinder.ios"
launch=$(xcrun simctl launch "$DEVICE" com.picfinder.ios)
echo "$launch"
python3 -u search-test/watch.py "$storage/Documents" "${launch##* }"
