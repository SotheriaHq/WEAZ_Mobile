#!/usr/bin/env bash
# Runs only inside a fresh isolated user+network namespace in CI.
set -euo pipefail
ip link set lo up
test -z "$(ip route show)"
test -r /dev/kvm && test -w /dev/kvm
# No default route; even unintended external API/telemetry cannot leave namespace.
export ADB_SERVER_SOCKET=tcp:127.0.0.1:5037 EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1
export EXPO_PUBLIC_API_URL=http://10.0.2.2:3040 EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:3040
export EXPO_PUBLIC_WEB_APP_URL=http://10.0.2.2:3040 EXPO_PUBLIC_ANDROID_PACKAGE=com.wiez.wiez.emulatorqa
tmp="$(mktemp -d)"
pids=()
cleanup() {
  adb -s emulator-5554 emu kill >/dev/null 2>&1 || true
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  adb kill-server >/dev/null 2>&1 || true
}
trap cleanup EXIT
python3 -u scripts/test-x86-native-fixture.py >"$tmp/fixture.log" 2>&1 & pids+=("$!")
timeout 15 bash -c 'until curl --silent --fail http://127.0.0.1:3040/health >/dev/null; do sleep 1; done'
npx --no-install expo start --dev-client --localhost --port 8081 >"$tmp/metro.log" 2>&1 & pids+=("$!")
timeout 60 bash -c 'until curl --silent --fail http://127.0.0.1:8081/status | grep -q "packager-status:running"; do sleep 1; done'
adb start-server
emulator -avd aru_qa_x86 -port 5554 -no-window -no-audio -wipe-data -no-snapshot -gpu swiftshader_indirect -accel on >"$tmp/emulator.log" 2>&1 & pids+=("$!")
timeout 180 adb -s emulator-5554 wait-for-device
timeout 180 bash -c 'until [ "$(adb -s emulator-5554 shell getprop sys.boot_completed | tr -d "\r")" = 1 ]; do sleep 2; done'
test "$(adb -s emulator-5554 shell getprop ro.product.cpu.abi | tr -d '\r')" = x86_64
adb -s emulator-5554 shell wm size 720x1280
adb -s emulator-5554 shell wm density 280
adb -s emulator-5554 shell input keyevent 82
adb -s emulator-5554 reverse tcp:8081 tcp:8081
# Local ephemeral debug package only; no release APK/tag/artifact or physical install.
adb -s emulator-5554 install android/app/build/outputs/apk/debug/app-debug.apk
python3 scripts/test-x86-native-visual-proof.py "$tmp"
