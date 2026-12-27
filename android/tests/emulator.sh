#!/usr/bin/env bash
# Only run on a disposable Linux CI runner with the Android SDK and KVM.
set -euo pipefail
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
export ANDROID_SERIAL=emulator-5554
export ANDROID_USER_HOME="$HOME/.android"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
system_image="system-images;android-35;default;x86_64"
sdkmanager --install 'emulator' "$system_image" >/dev/null
echo no | avdmanager create avd -n picfinder_test -k "$system_image" -d pixel_6 -p "$ANDROID_AVD_HOME/picfinder_test.avd"
if [[ ! -s "$ANDROID_AVD_HOME/picfinder_test.ini" ]]; then
  # New command-line tools may put the index under XDG_CONFIG_HOME.
  test -s "$ANDROID_AVD_HOME/picfinder_test.avd/config.ini"
  printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-35\n' "$ANDROID_AVD_HOME/picfinder_test.avd" > "$ANDROID_AVD_HOME/picfinder_test.ini"
fi
emulator -list-avds | grep -Fx picfinder_test
# Set the resolution before boot. Resizing the display while the launcher
# initializes can leave a system ANR dialog on top of a working WebView.
sed -i -E 's/^hw.lcd.width *=.*/hw.lcd.width=720/;s/^hw.lcd.height *=.*/hw.lcd.height=1600/;s/^hw.lcd.density *=.*/hw.lcd.density=300/' "$ANDROID_AVD_HOME/picfinder_test.avd/config.ini"
if [[ ! -w /dev/kvm ]]; then
  sudo setfacl -m "u:$(id -un):rw" /dev/kvm
fi
adb start-server
emulator -avd picfinder_test -port 5554 -no-window -no-audio -no-snapshot -no-boot-anim \
  -gpu swiftshader -feature -Vulkan -cores 2 -memory 3072 -camera-front none -camera-back none > "$RUNNER_TEMP/emulator.log" 2>&1 &
vm=$!
trap 'tail -20 "$RUNNER_TEMP/emulator.log"; adb emu kill >/dev/null 2>&1 || true' EXIT
for attempt in {1..120}; do
  if ! kill -0 "$vm"; then tail -40 "$RUNNER_TEMP/emulator.log"; exit 1; fi
  if [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == "1" ]]; then break; fi
  sleep 2
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1"
adb shell input keyevent 82
adb shell settings put global animator_duration_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global window_animation_scale 0
adb shell settings put system screen_off_timeout 600000
adb shell svc power stayon true
adb shell am wait-for-broadcast-idle
adb install android/app/build/outputs/apk/debug/app-debug.apk
mkdir -p android/build/emulator
adb shell am start -W -n com.picfinder.android/.MainActivity
node android/tests/installed.mjs
adb shell am force-stop com.picfinder.android
adb shell am start -W -n com.picfinder.android/.MainActivity
node android/tests/installed.mjs restart
adb shell am force-stop com.picfinder.android
# Only our disposable emulator receives these local fixtures.
node --input-type=module -e "import sharp from 'sharp'; await sharp({create:{width:2600,height:1800,channels:3,background:'#3455a3'}}).withMetadata().jpeg().toFile('android/build/test-photo.jpg')"
adb shell mkdir -p /sdcard/Pictures
for name in PicFinderTestA PicFinderTestB; do
  adb push android/build/test-photo.jpg "/sdcard/Pictures/$name.jpg"
  adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Pictures/$name.jpg"
done
adb shell am wait-for-broadcast-idle
adb shell am start -W -n com.picfinder.android/.MainActivity
node android/tests/installed.mjs media
adb shell am force-stop com.picfinder.android
adb shell pm revoke com.picfinder.android android.permission.READ_MEDIA_IMAGES
adb shell pm revoke com.picfinder.android android.permission.READ_MEDIA_VISUAL_USER_SELECTED
adb shell am start -W -n com.picfinder.android/.MainActivity
node android/tests/installed.mjs revoked
