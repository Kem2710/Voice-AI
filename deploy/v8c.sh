#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export CD2_UID="$(id -u)" CD2_GID="$(id -g)"
fail(){ printf 'ERROR: %s\n' "$*" >&2; exit 1; }
base(){ docker compose --project-name cd2 --env-file backend/.env -f compose.v8b.yml "$@"; }
proxy(){ docker compose --project-name cd2 --env-file backend/.env -f compose.v8b.yml -f compose.v8c.yml "$@"; }
full(){ docker compose --project-name cd2 --env-file backend/.env -f compose.v8b.yml -f compose.v8c.yml -f compose.v8c-app.yml "$@"; }
check(){
  [[ "$CD2_UID" != 0 ]] || fail 'Run as your normal Ubuntu user, not sudo.'
  [[ -f backend/.env && -f compose.v8b.yml && -f deploy/nginx/v8c.conf ]] || fail 'Missing V8B or V8C configuration.'
  docker info >/dev/null
  docker volume inspect cd2_pg_data cd2_n8n_data >/dev/null
  docker image inspect cd2-backend:v8a cd2-frontend:v8a >/dev/null
  for c in call_postgres call_n8n cd2-backend-v8b cd2-frontend-v8b; do
    [[ "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$c")" == cd2 ]] || fail "$c is not in project cd2."
    [[ "$(docker inspect -f '{{.State.Health.Status}}' "$c")" == healthy ]] || fail "$c is not healthy."
  done
}
smoke(){
  local u=http://localhost:8080
  curl -fsS "$u/_nginx_health"
  curl -fsS -o /dev/null -w 'Frontend: %{http_code}\n' "$u/"
  curl -fsS -o /dev/null -w 'Backend: %{http_code}\n' "$u/api/"
  curl -fsS "$u/api/auth/oauth/status"; printf '\n'
  local code
  code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$u/api/calls/1/result")
  [[ "$code" == 404 ]] || fail "Callback proxy block returned $code, expected 404."
  printf 'Callback proxy block: %s\n' "$code"
}
case "${1:-}" in
  stage1)
    check
    proxy config --quiet
    docker pull nginx:stable-alpine
    proxy run --rm --no-deps nginx nginx -t
    proxy up -d --no-deps --no-build --pull never --wait --wait-timeout 90 nginx
    smoke
    printf 'Stage 1 only: existing app still uses localhost:3000/3001.\n'
    ;;
  build)
    check
    docker build --build-arg NEXT_PUBLIC_API_URL=/api -t cd2-frontend:v8c ./frontend
    ;;
  stage2)
    check
    docker image inspect cd2-frontend:v8c >/dev/null
    full config --quiet
    smoke
    printf 'Add Google redirect URI http://localhost:8080/api/auth/oauth/google/callback first.\n'
    printf 'Ensure no analysis is pending; close the old localhost:3000 browser tabs.\n'
    read -r -p 'Type READY to switch frontend/backend to the proxy: ' confirm
    [[ "$confirm" == READY ]] || fail 'Cancelled.'
    printf 'If anything fails, run: bash deploy/v8c.sh rollback\n'
    full stop nginx
    full up -d --no-deps --no-build --pull never --wait --wait-timeout 180 backend frontend
    full up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 90 nginx
    smoke
    full ps
    ;;
  ps) full ps ;;
  smoke) smoke ;;
  logs) full logs --tail=80 "${@:2}" ;;
  rollback)
    # Revert app configuration only, not data. Never use down -v.
    docker image inspect cd2-backend:v8a cd2-frontend:v8a >/dev/null
    printf 'Ensure no AI analysis is running. Restore V8B ports and origins; keep volumes.\n'
    read -r -p 'Type ROLLBACK to continue: ' confirm
    [[ "$confirm" == ROLLBACK ]] || fail 'Cancelled.'
    proxy stop nginx
    proxy rm -f nginx
    base up -d --no-deps --no-build --pull never --wait --wait-timeout 180 backend frontend
    base ps
    ;;
  *) printf 'Usage: bash deploy/v8c.sh {stage1|build|stage2|ps|smoke|logs [service]|rollback}\n'; exit 1 ;;
esac
