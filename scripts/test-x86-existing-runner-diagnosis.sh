#!/usr/bin/env bash
# Existing runner capability inventory only. No install, SDK update, sudo, ACL, build or emulator launch.
set -uo pipefail
missing=0
fail() { printf '::error::%s\n' "$1"; missing=1; }
sdk=/usr/local/lib/android/sdk
printf 'Existing SDK env: ANDROID_HOME=%s ANDROID_SDK_ROOT=%s\n' "${ANDROID_HOME:-unset}" "${ANDROID_SDK_ROOT:-unset}"
for value in "${ANDROID_HOME:-}" "${ANDROID_SDK_ROOT:-}"; do
  if [[ -n "$value" && "$(readlink -f "$value")" != "$sdk" ]]; then fail "SDK_ROOT_MISMATCH"; fi
done
if [[ ! -d "$sdk" || "$(readlink -f "$sdk")" != "$sdk" ]]; then fail "SDK_ROOT_MISSING_OR_UNEXPECTED"; fi
for entry in cmdline-tools/latest/bin/sdkmanager cmdline-tools/latest/bin/avdmanager platform-tools/adb emulator/emulator; do
  p="$sdk/$entry"
  resolved="$(readlink -f "$p" 2>/dev/null || true)"
  if [[ -f "$p" && -x "$p" && "$resolved" == "$sdk/"* ]]; then
    printf 'FOUND %s -> %s\n' "$entry" "$resolved"
  else
    fail "EXISTING_SDK_TOOL_MISSING:$entry"
  fi
done
for package in cmdline-tools/latest platform-tools emulator system-images/android-35/default/x86_64; do
  meta="$sdk/$package/source.properties"
  if [[ -f "$meta" && -r "$meta" && "$(readlink -f "$meta")" == "$sdk/"* ]]; then
    printf 'PACKAGE %s\n' "$package"
    grep -E '^(Pkg\.Revision|Pkg\.Path|AndroidVersion\.ApiLevel|SystemImage\.Abi)=' "$meta" || true
    sha256sum "$meta"
  else
    fail "EXISTING_SDK_PACKAGE_METADATA_MISSING:$package"
  fi
done
if [[ ! -r "$sdk/system-images/android-35/default/x86_64/package.xml" ]]; then fail "EXISTING_API35_X86_IMAGE_MISSING"; fi
for tool in ffmpeg tesseract unshare ip python3 timeout curl; do
  if found="$(command -v "$tool")"; then printf 'FOUND %s -> %s\n' "$tool" "$found"; else fail "RUNTIME_TOOL_MISSING:$tool"; fi
done
for tool in /usr/bin/getfacl /usr/bin/setfacl /usr/bin/sudo; do
  if [[ -x "$tool" && ! -L "$tool" && "$(stat -c '%u' "$tool")" == 0 && ! -w "$tool" ]]; then
    printf 'FOUND trusted ACL tool %s\n' "$tool"
  else fail "TRUSTED_ACL_TOOL_MISSING:$tool"; fi
done
if [[ -n "${JAVA_HOME_17_X64:-}" && -x "$JAVA_HOME_17_X64/bin/java" ]]; then
  printf 'FOUND JDK17 %s\n' "$(readlink -f "$JAVA_HOME_17_X64")"
  "$JAVA_HOME_17_X64/bin/java" -version 2>&1 || fail "JDK17_CANNOT_EXECUTE"
else fail "EXISTING_JDK17_MISSING"; fi
if [[ -c /dev/kvm && ! -L /dev/kvm ]]; then
  stat -c 'KVM existing %A uid=%u gid=%g device=%t:%T mode=%a' /dev/kvm
  if [[ -r /dev/kvm && -w /dev/kvm ]]; then echo KVM_UNPRIVILEGED_ALREADY_ACCESSIBLE; else echo KVM_TEMP_ACL_REQUIRED_LATER; fi
else fail "KVM_DEVICE_ABSENT"; fi
if command -v unshare >/dev/null && command -v ip >/dev/null && command -v timeout >/dev/null; then
  # New disposable, unprivileged namespace; no device/host ACL or network policy changes.
  if timeout 15 unshare --user --map-root-user --net sh -ec 'ip link set lo up; test -z "$(ip route show)"'; then
    echo ISOLATED_LOOPBACK_NAMESPACE_AVAILABLE
  else fail "ISOLATED_LOOPBACK_NAMESPACE_UNAVAILABLE"; fi
else fail "NAMESPACE_TOOLS_MISSING"; fi
if ((missing)); then echo 'Diagnostic incomplete: missing prerequisites; no actual app or permission action.'; exit 1; fi
echo 'All existing prerequisites found; not emulator execution or permission approval.'
