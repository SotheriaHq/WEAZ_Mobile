#!/usr/bin/env bash
# One temporary job UID ACL for one existing KVM device only.
set -eEuo pipefail
umask 077
check_runner() {
  [[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted &&
     "${RUNNER_OS:-}" == Linux && "${GITHUB_REPOSITORY:-}" == SotheriaHq/WEAZ_Mobile &&
     "${GITHUB_EVENT_NAME:-}" == pull_request && "${GITHUB_RUN_ATTEMPT:-}" == 1 &&
     "${GITHUB_HEAD_REF:-}" == qa/sit-x86-native-visual-proof-20270101 &&
     "$(id -un)" == runner && "$(id -u)" =~ ^[1-9][0-9]*$ ]] || return 1
  [[ -d "${RUNNER_TEMP:?}" && -w "$RUNNER_TEMP" && -f "${GITHUB_ENV:?}" ]] || return 1
  python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert d["action"]=="synchronize" and d["before"]=="b7675f4c258498c02bf1ef25a39ff38d661a5df6" and d["pull_request"]["number"]==298 and d["pull_request"]["head"]["repo"]["full_name"]=="SotheriaHq/WEAZ_Mobile"' "${GITHUB_EVENT_PATH:?}" || return 1
}
check_device() {
  [[ -c /dev/kvm && ! -L /dev/kvm && "$(stat -c '%t:%T' /dev/kvm)" == a:e8 &&
     "$(stat -c '%u:%a' /dev/kvm)" == 0:660 ]] || return 1
}
check_tools() {
  for tool in /usr/bin/getfacl /usr/bin/setfacl /usr/bin/sudo; do
    [[ -x "$tool" && ! -L "$tool" && "$(stat -c '%u' "$tool")" == 0 && ! -w "$tool" ]] || return 1
  done
}
basic_acl() { /usr/bin/getfacl -c -p -n /dev/kvm | sed '/^$/d'; }
identity() { stat -c '%D:%i:%t:%T:%u:%g:%a' /dev/kvm; }
simple_acl() { printf 'user::rw-\ngroup::rw-\nother::---'; }
granted_acl() { printf 'user::rw-\nuser:%s:rw-\ngroup::rw-\nmask::rw-\nother::---' "$1"; }
restore() {
  local dir="$1" original current uid
  # Explicit returns are essential: this function can be called from a trap
  # using ||, which disables Bash errexit inside conditional function calls.
  check_runner || return 1
  check_device || return 1
  check_tools || return 1
  [[ -d "$dir" && ! -L "$dir" && "$(dirname -- "$dir")" == "$RUNNER_TEMP" &&
     "$(basename -- "$dir")" =~ ^aru-kvm-acl\.[A-Za-z0-9]+$ &&
     "$(stat -c '%u:%a' "$dir")" == "$(id -u):700" ]] || return 1
  for file in "$dir/original.acl" "$dir/original.sha" "$dir/device.identity" "$dir/job.uid"; do
    [[ -f "$file" && ! -L "$file" && "$(stat -c '%u:%a' "$file")" == "$(id -u):600" ]] || return 1
  done
  uid="$(id -u)" || return 1
  [[ "$(cat "$dir/job.uid")" == "$uid" &&
     "$(cat "$dir/device.identity")" == "$(identity)" ]] || return 1
  original="$(cat "$dir/original.acl")" || return 1
  [[ "$(sha256sum "$dir/original.acl" | awk '{print $1}')" == "$(cat "$dir/original.sha")" ]] || return 1
  [[ "$(grep -cx '# file: /dev/kvm' "$dir/original.acl")" == 1 &&
     "$(grep -c '^# file:' "$dir/original.acl")" == 1 &&
     "$(grep -cx '# owner: 0' "$dir/original.acl")" == 1 &&
     "$(grep -cx "# group: $(stat -c '%g' /dev/kvm)" "$dir/original.acl")" == 1 &&
     "$(grep -v '^#' "$dir/original.acl" | sed '/^$/d')" == "$(simple_acl)" ]] || return 1
  current="$(/usr/bin/getfacl -p -n /dev/kvm)" || return 1
  if [[ "$current" != "$original" ]]; then
    # Only our exact one-UID ACL can be removed. Pre-existing/other named ACLs
    # are never changed. Never pass writable backup files to a privileged tool.
    check_device || return 1
    check_tools || return 1
    [[ "$(identity)" == "$(cat "$dir/device.identity")" &&
       "$(basic_acl)" == "$(granted_acl "$uid")" ]] || return 1
    /usr/bin/sudo -n /usr/bin/setfacl -b /dev/kvm || return 1
  fi
  check_device || return 1
  [[ "$(identity)" == "$(cat "$dir/device.identity")" &&
     "$(/usr/bin/getfacl -p -n /dev/kvm)" == "$original" ]] || return 1
  echo "KVM_JOB_ACL_RESTORED_EXACT"
}
grant() {
  check_runner || return 1
  check_device || return 1
  if [[ -r /dev/kvm && -w /dev/kvm ]]; then
    echo "KVM_ALREADY_ACCESSIBLE_NO_PERMISSION_CHANGE"
    return
  fi
  check_tools || return 1
  local uid dir
  uid="$(id -u)" || return 1
  [[ "$(basic_acl)" == "$(simple_acl)" ]] || {
    echo "::error::KVM_PREEXISTING_ACL_NOT_SIMPLE"; return 1;
  }
  dir="$(mktemp -d "$RUNNER_TEMP/aru-kvm-acl.XXXXXX")" || return 1
  /usr/bin/getfacl -p -n /dev/kvm >"$dir/original.acl" || return 1
  sha256sum "$dir/original.acl" | awk '{print $1}' >"$dir/original.sha" || return 1
  identity >"$dir/device.identity" || return 1
  printf '%s\n' "$uid" >"$dir/job.uid" || return 1
  printf 'ARU_KVM_ACL_DIR=%s\n' "$dir" >>"$GITHUB_ENV" || return 1
  # Restore state is recorded before any ACL change. Explicit rollback on grant
  # or postcondition failure, signal trap during grant, always() afterwards.
  trap 'trap - INT TERM; restore "$dir" || echo "::error::KVM_ACL_RESTORE_FAILED"; exit 1' INT TERM
  if ! check_device || ! check_tools || [[ "$(identity)" != "$(cat "$dir/device.identity")" ||
     "$(basic_acl)" != "$(simple_acl)" ]]; then return 1; fi
  if ! /usr/bin/sudo -n /usr/bin/setfacl -m "u:$uid:rw" /dev/kvm ||
     [[ "$(basic_acl)" != "$(granted_acl "$uid")" || ! -r /dev/kvm || ! -w /dev/kvm ||
        "$(identity)" != "$(cat "$dir/device.identity")" ]]; then
    restore "$dir" || echo "::error::KVM_ACL_RESTORE_FAILED"
    return 1
  fi
  trap - INT TERM
  echo "KVM_EXACT_TEMPORARY_JOB_USER_RW_ACL_GRANTED uid=$uid"
}
case "${1:-}" in
  grant) grant ;;
  restore)
    if [[ -n "${ARU_KVM_ACL_DIR:-}" ]]; then
      if ! restore "$ARU_KVM_ACL_DIR"; then echo "::error::KVM_ACL_RESTORE_FAILED"; exit 1; fi
    else echo "KVM_NO_TEMPORARY_ACL_TO_RESTORE"; fi
    ;;
  *) echo 'usage: grant|restore' >&2; exit 2 ;;
esac
