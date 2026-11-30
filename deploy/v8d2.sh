#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export CD2_UID="$(id -u)" CD2_GID="$(id -g)"
umask 077
fail(){ printf 'ERROR: %s\n' "$*" >&2; exit 1; }
full(){ docker compose --project-name cd2 --env-file backend/.env -f compose.v8b.yml -f compose.v8c.yml -f compose.v8c-app.yml "$@"; }
state="$HOME/.local/state/CD2-v8d2"
conf=deploy/nginx/v8c.conf
comp=compose.v8c.yml
original_conf=3ff927fb5db8d812460c73f64687e10f9f8a5b385e389c7a804ce27df4ec927f
original_comp=e708e54818f220896fd1712f3d6804702d05ddf91c847be79c47f691641a3d42
hash(){ sha256sum "$1" | cut -d' ' -f1; }
check(){
  [[ "$CD2_UID" != 0 ]] || fail 'Use your normal Ubuntu user.'
  bash deploy/v8d.sh preflight
  for f in "$conf" "$comp" deploy/nginx/v8d2.conf deploy/nginx/compose.v8c.hardened.yml; do [[ -f "$f" ]] || fail "Missing $f"; done
}
replace(){ local src="$1" dst="$2" tmp; tmp=$(mktemp "${dst}.XXXXXX") || return 1; cat "$src" > "$tmp" && chmod --reference="$dst" "$tmp" && mv -f -- "$tmp" "$dst" || { rm -f -- "$tmp"; return 1; }; }
recreate(){
  full config --quiet && full run --rm --no-deps nginx nginx -t && full up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 90 nginx
}
smoke(){
  bash deploy/v8c.sh smoke || return 1
  local code u=http://localhost:8080
  code=$(curl --max-time 10 -sS -o /dev/null -w '%{http_code}' -X POST "$u/api/analyses/1/fail") || return 1
  [[ "$code" == 404 ]] || { echo "Unexpected internal callback status: $code"; return 1; }
  printf 'PASS analysis callback blocked: %s\n' "$code"
  code=$(curl --max-time 10 -sS -o /dev/null -w '%{http_code}' -X POST -H 'Content-Length: 16777216' -H 'Expect: 100-continue' --data '' "$u/api/calls") || return 1
  [[ "$code" == 413 ]] || { echo "Unexpected oversized upload status: $code"; return 1; }
  printf 'PASS oversized upload blocked: %s\n' "$code"
  curl -fsS --max-time 10 http://localhost:5678/healthz >/dev/null || return 1
  [[ $(docker inspect -f '{{.HostConfig.LogConfig.Type}} {{index .HostConfig.LogConfig.Config "max-size"}} {{index .HostConfig.LogConfig.Config "max-file"}}' cd2-nginx-v8c) == 'json-file 10m 3' ]] || { echo 'Unexpected nginx log rotation'; return 1; }
  printf 'PASS nginx log rotation\n'
}
restore(){
  replace "$1/v8c.conf" "$conf" && replace "$1/compose.v8c.yml" "$comp" && recreate && bash deploy/v8c.sh smoke
}
case "${1:-}" in
  apply)
    check
    [[ $(hash "$conf") == "$original_conf" && $(hash "$comp") == "$original_comp" ]] || fail 'V8C files differ from expected baseline. No changes made. Inspect local modifications first.'
    printf 'Close website tabs and confirm no pending AI runs. Only nginx is recreated.\n'
    read -r -p 'Type SECURITY to continue: ' answer
    [[ "$answer" == SECURITY ]] || fail 'Cancelled.'
    mkdir -p "$state"
    chmod 700 "$state"
    b=$(mktemp -d "$state/original-XXXXXX")
    cp -p "$conf" "$b/v8c.conf"
    cp -p "$comp" "$b/compose.v8c.yml"
    printf '%s\n' "$b" > "$state/latest"
    printf 'Config backup: %s\n' "$b"
    if replace deploy/nginx/v8d2.conf "$conf" && replace deploy/nginx/compose.v8c.hardened.yml "$comp" && recreate && smoke; then
      echo 'PASS V8D.2 proxy hardening. Manual login/audio/role tests still required.'
      full ps
    else
      echo 'Hardening failed; attempting to restore V8C.' >&2
      restore "$b" || fail 'Automatic rollback failed. Run rollback; preserve volumes.'
      fail 'Original V8C restored.'
    fi
    ;;
  smoke) smoke;;
  rate-test)
    printf 'Close app tabs; this test temporarily uses the local authentication rate bucket. No credentials sent.\n'
    read -r -p 'Type TEST to continue: ' answer
    [[ "$answer" == TEST ]] || fail 'Cancelled.'
    found=0
    for i in {1..9}; do
      code=$(curl --max-time 5 -sS -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data '{}' http://localhost:8080/api/auth/login)
      printf 'Request %s: %s\n' "$i" "$code"
      [[ "$code" == 403 || "$code" == 429 ]] || fail "Unexpected status: $code"
      if [[ "$code" == 429 ]]; then found=1; break; fi
    done
    [[ "$found" == 1 ]] || fail 'No 429 detected.'
    echo 'PASS rate limit. Wait for the bucket to recover before logging in (about one minute).'
    ;;
  log-status)
    for c in call_postgres call_n8n cd2-backend-v8b cd2-frontend-v8b cd2-nginx-v8c; do
      docker inspect -f '{{.Name}} {{.HostConfig.LogConfig.Type}}' "$c"
      docker inspect -f '  max-size={{index .HostConfig.LogConfig.Config "max-size"}} max-file={{index .HostConfig.LogConfig.Config "max-file"}}' "$c"
    done;;
  rollback)
    [[ -f "$state/latest" ]] || fail 'No V8D.2 config backup found.'
    b=$(cat "$state/latest")
    [[ "$b" == "$state/"* && -f "$b/v8c.conf" && -f "$b/compose.v8c.yml" ]] || fail 'Invalid backup path.'
    [[ $(hash "$b/v8c.conf") == "$original_conf" && $(hash "$b/compose.v8c.yml") == "$original_comp" ]] || fail 'Backup hashes differ.'
    read -r -p 'Type ROLLBACK to restore only V8C nginx: ' answer
    [[ "$answer" == ROLLBACK ]] || fail 'Cancelled.'
    restore "$b" || fail 'Rollback failed; keep volumes.'
    full ps;;
  *) echo 'Usage: bash deploy/v8d2.sh {apply|smoke|rate-test|log-status|rollback}'; exit 1;;
esac
