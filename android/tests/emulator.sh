#!/usr/bin/env bash
# Only run on a disposable Linux CI runner with the Android SDK and KVM.
set -euo pipefail
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
export ANDROID_SERIAL=emulator-5554
system_image="system-images;android-35;google_apis;x86_64"
sdkmanager --install 'emulator' "$system_image" >/dev/null
echo no | avdmanager create avd -n picfinder_test -k "$system_image" -d pixel_6
if [[ ! -w /dev/kvm ]]; then
  sudo setfacl -m "u:$(id -un):rw" /dev/kvm
fi
adb start-server
emulator -avd picfinder_test -port 5554 -no-window -no-audio -no-snapshot -no-boot-anim \
  -gpu swiftshader_indirect -camera-front none -camera-back none > "$RUNNER_TEMP/emulator.log" 2>&1 &
vm=$!
trap 'adb emu kill >/dev/null 2>&1 || true' EXIT
for attempt in {1..120}; do
  if ! kill -0 "$vm"; then tail -40 "$RUNNER_TEMP/emulator.log"; exit 1; fi
  if [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == "1" ]]; then break; fi
  sleep 2
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1"
adb shell input keyevent 82
adb install android/app/build/outputs/apk/debug/app-debug.apk
mkdir -p android/build/emulator
adb shell am start -W -n com.picfinder.android/.MainActivity
node android/tests/installed.mjs
adb shell am force-stop com.picfinder.android
adb shell am start -W -n com.picfinder.android/.MainActivity
node android/tests/installed.mjs restart
