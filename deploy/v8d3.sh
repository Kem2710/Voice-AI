#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
umask 077
export CD2_UID="$(id -u)" CD2_GID="$(id -g)"
export CD2_TLS_DIR="$HOME/.local/share/CD2-v8d3/tls"
base_url=https://localhost:8443
fail(){ printf 'ERROR: %s\n' "$*" >&2; exit 1; }
base(){ docker compose --project-name cd2 --env-file backend/.env -f compose.v8b.yml -f compose.v8c.yml -f compose.v8c-app.yml "$@"; }
full(){ docker compose --project-name cd2 --env-file backend/.env -f compose.v8b.yml -f compose.v8c.yml -f compose.v8c-app.yml -f compose.v8d3-local.yml "$@"; }
check_hash(){ [[ $(sha256sum "$1" | cut -d' ' -f1) == "$2" ]] || fail "Unexpected baseline $1; no changes made."; }
baseline(){
  check_hash deploy/nginx/v8c.conf 964c1bb6728b1beb20ddc3caf01d3becd84963c5526420bd78a8517ab0000d00
  check_hash compose.v8c.yml 0a767996b228de7655fab3216e8792a2df1fa87bac4e1eab4d2b2cfee3604da5
  check_hash compose.v8c-app.yml 29717b529f68e1cb652c6a80fdb7a4078281307f5e681b10c31bddc539dd7396
  check_hash compose.v8b.yml df80f9f7626324e09cef70de2fe99e346c5fab6bd17855f9da1dca649ecc7ab3
}
certcheck(){
  command -v mkcert >/dev/null || fail 'Install mkcert and libnss3-tools first.'
  CA="$(mkcert -CAROOT)/rootCA.pem"
  [[ -s "$CA" && -s "$CD2_TLS_DIR/localhost.pem" && -s "$CD2_TLS_DIR/localhost-key.pem" ]] || fail 'Run cert first.'
  openssl verify -CAfile "$CA" -verify_hostname localhost "$CD2_TLS_DIR/localhost.pem" >/dev/null || return 1
  openssl x509 -checkend 604800 -noout -in "$CD2_TLS_DIR/localhost.pem" >/dev/null || fail 'Certificate expires within 7 days; renew before applying.'
}
https(){ curl --noproxy '*' --cacert "$CA" --max-time 15 "$@"; }
expect(){ local expected="$1" actual; shift; actual=$(https -sS -o /dev/null -w '%{http_code}' "$@") || return 1; [[ "$actual" == "$expected" ]] || { echo "Expected $expected, received $actual" >&2; return 1; }; printf 'PASS HTTP %s\n' "$actual"; }
smoke(){
  certcheck || return 1
  local loc
  loc=$(curl --noproxy '*' --max-time 10 -sS -o /dev/null -w '%{http_code} %{redirect_url}' 'http://localhost:8080/login?probe=1') || return 1
  [[ "$loc" == '308 https://localhost:8443/login?probe=1' ]] || { echo "Unexpected HTTP redirect: $loc" >&2; return 1; }
  echo 'PASS HTTP redirect (path and query preserved)'
  expect 200 "$base_url/_nginx_health" || return 1
  expect 200 "$base_url/" || return 1
  expect 200 "$base_url/api/" || return 1
  https -fsS "$base_url/api/auth/oauth/status" || return 1; printf '\n'
  expect 404 -X POST "$base_url/api/calls/1/result" || return 1
  expect 404 -X POST "$base_url/api/analyses/1/fail" || return 1
  expect 413 -X POST -H 'Content-Length: 16777216' -H 'Expect: 100-continue' --data '' "$base_url/api/calls" || return 1
  curl --noproxy '*' -fsS --max-time 10 http://localhost:5678/healthz >/dev/null || return 1
  local c
  for c in call_postgres call_n8n cd2-backend-v8b cd2-frontend-v8b cd2-nginx-v8c; do
    [[ $(docker inspect -f '{{.State.Health.Status}}' "$c") == healthy ]] || return 1
  done
  for c in call_postgres cd2-backend-v8b cd2-frontend-v8b; do [[ -z $(docker port "$c") ]] || return 1; done
  [[ $(docker port call_n8n 5678/tcp) == 127.0.0.1:5678 ]] || return 1
  [[ $(docker port cd2-nginx-v8c 80/tcp) == 127.0.0.1:8080 ]] || return 1
  [[ $(docker port cd2-nginx-v8c 443/tcp) == 127.0.0.1:8443 ]] || return 1
  [[ $(docker inspect -f '{{.HostConfig.LogConfig.Type}} {{index .HostConfig.LogConfig.Config "max-size"}} {{index .HostConfig.LogConfig.Config "max-file"}}' cd2-nginx-v8c) == 'json-file 10m 3' ]] || return 1
  echo 'PASS five healthy services, loopback isolation and nginx log rotation'
}
restore(){
  base stop nginx && base up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 180 backend && base up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 90 nginx && bash deploy/v8d2.sh smoke
}
[[ "$CD2_UID" != 0 ]] || fail 'Run as your normal Ubuntu user.'
case "${1:-}" in
  cert)
    command -v mkcert >/dev/null || fail 'Install mkcert and libnss3-tools first.'
    mkdir -p "$CD2_TLS_DIR"; chmod 700 "$CD2_TLS_DIR"
    mkcert -install
    if [[ -e "$CD2_TLS_DIR/localhost.pem" || -e "$CD2_TLS_DIR/localhost-key.pem" ]]; then
      certcheck; echo 'Existing valid certificate retained.'
    else
      mkcert -cert-file "$CD2_TLS_DIR/localhost.pem" -key-file "$CD2_TLS_DIR/localhost-key.pem" localhost
      chmod 600 "$CD2_TLS_DIR/localhost-key.pem"
      certcheck
    fi
    openssl x509 -in "$CD2_TLS_DIR/localhost.pem" -noout -dates
    echo 'PASS certificate; restart browser if trust was just installed.'
    ;;
  apply)
    baseline; certcheck
    bash deploy/v8d.sh preflight
    bash deploy/v8d2.sh smoke
    full config --quiet
    full run --rm --no-deps nginx nginx -t
    echo 'Add https://localhost:8443/api/auth/oauth/google/callback in Google Cloud first; retain old URI.'
    echo 'Confirm no pending AI runs or running n8n executions; close app tabs.'
    read -r -p 'Type HTTPS to continue: ' answer
    [[ "$answer" == HTTPS ]] || fail 'Cancelled.'
    echo 'Original V8D.2 files remain unchanged. Rollback: bash deploy/v8d3.sh rollback'
    if full stop nginx && full up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 180 backend && full up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 90 nginx && smoke; then
      full ps; echo 'PASS local HTTPS infrastructure; manual end-to-end tests required.'
    else
      echo 'Apply failed; attempting rollback to V8D.2.' >&2
      restore || fail 'Rollback failed. Preserve volumes; inspect logs.'
      fail 'V8D.2 restored.'
    fi
    ;;
  smoke) smoke;;
  ps) full ps;;
  logs) full logs --tail=80 "${@:2}";;
  rollback)
    baseline
    echo 'Confirm no pending AI runs or running n8n executions.'
    read -r -p 'Type ROLLBACK to restore V8D.2 HTTP: ' answer
    [[ "$answer" == ROLLBACK ]] || fail 'Cancelled.'
    restore || fail 'Rollback failed; preserve volumes.'
    base ps;;
  *) echo 'Usage: bash deploy/v8d3.sh {cert|apply|smoke|ps|logs [service]|rollback}'; exit 1;;
esac
