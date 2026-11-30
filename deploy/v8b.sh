#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export CD2_UID="$(id -u)" CD2_GID="$(id -g)"
umask 077
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
compose() { docker compose --project-name cd2 --env-file backend/.env -f compose.v8b.yml "$@"; }
old_compose() { docker compose --project-name cd2 -f docker-compose.yml -f deploy/rollback-images.v8b.yml "$@"; }
exists() { docker container inspect "$1" >/dev/null 2>&1; }
stop_if_exists() { if exists "$1"; then docker stop "$1"; fi; }
check_project() {
  local actual
  actual="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$1")"
  [[ "$actual" == cd2 ]] || fail "$1 belongs to project '$actual', expected cd2; do not recreate it."
}
check_mount() {
  local actual
  actual="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "'"$2"'"}}{{.Name}}{{end}}{{end}}' "$1")"
  [[ "$actual" == "$3" ]] || fail "$1 mount does not match $3."
}
check_base() {
  [[ "$CD2_UID" != 0 ]] || fail 'Run as your normal Ubuntu user, not sudo.'
  [[ -f backend/.env && -f docker-compose.yml && -d backend/uploads ]] || fail 'Missing .env, old compose file or uploads directory.'
  [[ -w backend/uploads ]] || fail 'Your user cannot write to backend/uploads.'
  docker info >/dev/null
  docker volume inspect cd2_pg_data cd2_n8n_data >/dev/null
  docker image inspect cd2-backend:v8a cd2-frontend:v8a >/dev/null
}
case "${1:-}" in
  prepare)
    check_base
    if exists cd2-backend-v8b || exists cd2-frontend-v8b; then fail 'V8B containers already exist. Do not run prepare again.'; fi
    check_project call_postgres
    check_project call_n8n
    check_mount call_postgres /var/lib/postgresql/data cd2_pg_data
    check_mount call_n8n /home/node/.n8n cd2_n8n_data
    docker tag "$(docker inspect -f '{{.Image}}' call_postgres)" cd2-local/postgres:v8b
    docker tag "$(docker inspect -f '{{.Image}}' call_n8n)" cd2-local/n8n:v8b
    compose config --quiet
    printf 'Configuration and existing volume checks passed.\n'
    printf 'Stop dev servers (Ctrl+C) and ensure no analysis is pending before continuing.\n'
    read -r -p 'Type READY to stop V8A app containers and n8n and back up data: ' confirm
    [[ "$confirm" == READY ]] || fail 'Cancelled; no service stopped.'
    backup="$(mktemp -d "$HOME/CD2-backup-v8b-$(date +%Y%m%d-%H%M%S)-XXXXXX")"
    printf 'Private backup: %s\n' "$backup"
    cp -p docker-compose.yml "$backup/docker-compose.original.yml"
    cp -p backend/.env "$backup/backend.env"
    chmod 600 "$backup/backend.env" "$backup/docker-compose.original.yml"
    if [[ -f frontend/.env.local ]]; then cp -p frontend/.env.local "$backup/frontend.env.local"; chmod 600 "$backup/frontend.env.local"; fi
    stop_if_exists cd2-frontend-v8a
    stop_if_exists cd2-backend-v8a
    docker stop call_n8n >/dev/null
    # PostgreSQL stays up during a consistent logical dump. Use its actual configured user/db.
    docker exec call_postgres sh -ec 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$backup/database.dump"
    docker exec -i call_postgres pg_restore -l < "$backup/database.dump" > "$backup/database.contents.txt"
    test -s "$backup/database.dump" && test -s "$backup/database.contents.txt"
    # Offline n8n volume backup includes SQLite files, credentials and the stored encryption key.
    docker run --rm --network none --user 0 --entrypoint tar \
      --mount type=volume,source=cd2_n8n_data,target=/data,readonly \
      cd2-local/postgres:v8b -czf - -C /data . > "$backup/n8n-data.tar.gz"
    tar -tzf "$backup/n8n-data.tar.gz" >/dev/null
    tar -czf "$backup/uploads.tar.gz" -C backend uploads
    tar -tzf "$backup/uploads.tar.gz" >/dev/null
    printf '%s\n' "$backup" > deploy/.v8b-prepared
    printf '\nBackup verified (archive readability, not a full restore).\n'
    ls -lh "$backup"
    printf '\nNEXT: bash deploy/v8b.sh up\n'
    ;;
  up)
    check_base
    [[ -s deploy/.v8b-prepared ]] || fail 'Run prepare successfully first.'
    backup="$(cat deploy/.v8b-prepared)"
    [[ -s "$backup/database.dump" && -s "$backup/n8n-data.tar.gz" && -s "$backup/uploads.tar.gz" ]] || fail 'Backup files missing.'
    if exists cd2-backend-v8a || exists cd2-frontend-v8a; then fail 'Stop V8A containers first.'; fi
    compose config --quiet
    compose up -d --no-build --pull never --wait --wait-timeout 240
    compose ps
    ;;
  ps) compose ps ;;
  logs) compose logs --tail=50 "${@:2}" ;;
  stop) compose stop ;;
  rollback)
    check_base
    docker image inspect cd2-local/postgres:v8b cd2-local/n8n:v8b >/dev/null
    printf 'Stop all analysis jobs first. This restores V8A networking, not historical database contents.\n'
    read -r -p 'Type ROLLBACK to continue: ' confirm
    [[ "$confirm" == ROLLBACK ]] || fail 'Cancelled.'
    compose stop
    compose rm -f frontend backend
    old_compose up -d --no-build --pull never postgres n8n
    docker run -d --rm --name cd2-backend-v8a --network host --env-file backend/.env --user "$CD2_UID:$CD2_GID" --mount "type=bind,source=$PWD/backend/uploads,target=/app/uploads" cd2-backend:v8a
    docker run -d --rm --name cd2-frontend-v8a --network host -e HOSTNAME=127.0.0.1 cd2-frontend:v8a
    docker ps
    ;;
  *) printf 'Usage: bash deploy/v8b.sh {prepare|up|ps|logs [service]|stop|rollback}\n'; exit 1 ;;
esac
