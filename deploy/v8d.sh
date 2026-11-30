#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export CD2_UID="$(id -u)" CD2_GID="$(id -g)"
umask 077
fail(){ printf 'ERROR: %s\n' "$*" >&2; exit 1; }
full(){ docker compose --project-name cd2 --env-file backend/.env -f compose.v8b.yml -f compose.v8c.yml -f compose.v8c-app.yml "$@"; }
containers=(call_postgres call_n8n cd2-backend-v8b cd2-frontend-v8b cd2-nginx-v8c)
check_mount(){
  local actual
  actual=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "'"$2"'"}}{{.Name}}{{end}}{{end}}' "$1")
  [[ "$actual" == "$3" ]] || fail "$1 volume differs from $3."
}
preflight(){
  [[ "$CD2_UID" != 0 ]] || fail 'Run as your normal Ubuntu user, not sudo.'
  for f in backend/.env compose.v8b.yml compose.v8c.yml compose.v8c-app.yml deploy/nginx/v8c.conf deploy/v8c.sh; do [[ -f "$f" ]] || fail "Missing $f"; done
  [[ -d backend/uploads ]] || fail 'Missing uploads.'
  docker info >/dev/null
  full config --quiet
  docker volume inspect cd2_pg_data cd2_n8n_data >/dev/null
  for c in "${containers[@]}"; do
    [[ $(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$c") == cd2 ]] || fail "$c has unexpected project."
    [[ $(docker inspect -f '{{.State.Health.Status}}' "$c") == healthy ]] || fail "$c is not healthy."
    [[ $(docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' "$c") == unless-stopped ]] || fail "$c restart policy differs."
    printf 'PASS healthy + restart policy: %s\n' "$c"
  done
  check_mount call_postgres /var/lib/postgresql/data cd2_pg_data
  check_mount call_n8n /home/node/.n8n cd2_n8n_data
  for c in call_postgres cd2-backend-v8b cd2-frontend-v8b; do
    [[ -z $(docker port "$c") ]] || fail "$c has a published port."
  done
  [[ $(docker port call_n8n 5678/tcp) == 127.0.0.1:5678 ]] || fail 'Unexpected n8n binding.'
  [[ $(docker port cd2-nginx-v8c 80/tcp) == 127.0.0.1:8080 ]] || fail 'Unexpected nginx binding.'
  printf 'PASS port isolation and volume names\n'
  bash deploy/v8c.sh smoke
  curl -fsS http://localhost:5678/healthz >/dev/null
  printf 'PASS n8n health endpoint\n'
  printf 'Docker boot status: '; systemctl is-enabled docker 2>/dev/null || true
  printf 'Secret file permissions (names and modes only):\n'
  for f in backend/.env frontend/.env.local; do
    if [[ -f "$f" ]]; then
      stat -c '%a %n' "$f"
      if git ls-files --error-unmatch -- "$f" >/dev/null 2>&1; then printf 'WARNING: %s is tracked by Git. Do not push; rotate exposed secrets.\n' "$f"; fi
      if ! git check-ignore -q -- "$f"; then printf 'WARNING: %s is not ignored by Git (or is already tracked).\n' "$f"; fi
    fi
  done
  df -h "$HOME" .
  printf 'PASS local infrastructure preflight (not an end-to-end security test).\n'
}
backup() (
  preflight
  printf '\nClose app tabs. Confirm pending AI runs = 0 in monitoring AND no running n8n executions.\n'
  printf 'Nginx, backend and n8n will stop briefly; PostgreSQL stays running.\n'
  read -r -p 'Type BACKUP to continue: ' confirm
  [[ "$confirm" == BACKUP ]] || fail 'Cancelled; services unchanged.'
  local b
  b=$(mktemp -d "$HOME/CD2-backup-v8d-$(date +%Y%m%d-%H%M%S)-XXXXXX")
  printf 'Private backup: %s\n' "$b"
  printf 'INCOMPLETE\n' > "$b/STATUS"
  mkdir -p "$b/config"
  cp -p backend/.env "$b/config/backend.env"
  [[ ! -f frontend/.env.local ]] || cp -p frontend/.env.local "$b/config/frontend.env.local"
  cp -p compose.v8b.yml compose.v8c.yml compose.v8c-app.yml deploy/nginx/v8c.conf "$b/config/"
  chmod 600 "$b/config/"*
  for c in "${containers[@]}"; do
    docker inspect -f '{{.Name}} {{.Config.Image}} {{.Image}}' "$c"
    docker image inspect -f '{{json .RepoDigests}}' "$(docker inspect -f '{{.Image}}' "$c")"
  done > "$b/images.txt"
  local stopped=1
  recover(){
    local rc=$?
    trap - EXIT
    if [[ "$stopped" == 1 ]]; then
      printf '\nAttempting to restart existing V8C services...\n'
      if ! full up -d --no-recreate --no-build --pull never --wait --wait-timeout 240 n8n backend frontend nginx; then
        printf 'ERROR: restart failed. Run V8C compose up with the same overlays; do not delete volumes.\n' >&2
        rc=1
      fi
    fi
    exit "$rc"
  }
  trap recover EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  full stop nginx
  full stop backend n8n
  docker exec call_postgres sh -ec 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$b/database.dump"
  docker exec -i call_postgres pg_restore -l < "$b/database.dump" > "$b/database.contents.txt"
  [[ -s "$b/database.dump" && -s "$b/database.contents.txt" ]] || fail 'Database dump failed.'
  local pg_image
  pg_image=$(docker inspect -f '{{.Image}}' call_postgres)
  docker run --rm --network none --user 0 --entrypoint tar --mount type=volume,source=cd2_n8n_data,target=/data,readonly "$pg_image" -czf - -C /data . > "$b/n8n-data.tar.gz"
  tar -tzf "$b/n8n-data.tar.gz" >/dev/null
  tar -czf "$b/uploads.tar.gz" -C backend uploads
  tar -tzf "$b/uploads.tar.gz" >/dev/null
  full up -d --no-recreate --no-build --pull never --wait --wait-timeout 240 n8n backend frontend nginx
  stopped=0
  bash deploy/v8c.sh smoke
  curl -fsS http://localhost:5678/healthz >/dev/null
  (cd "$b"; sha256sum database.dump database.contents.txt n8n-data.tar.gz uploads.tar.gz images.txt config/* > SHA256SUMS; sha256sum -c SHA256SUMS >/dev/null)
  printf 'VERIFIED_ARCHIVES_NOT_RESTORED\n' > "$b/STATUS"
  printf '\nPASS backup archive checks and service restart. Full restore has not been tested.\n'
  printf 'Private backup: %s\n' "$b"
  du -sh "$b"
  full ps
)
case "${1:-}" in
  preflight) preflight;;
  backup) backup;;
  ps) full ps;;
  *) printf 'Usage: bash deploy/v8d.sh {preflight|backup|ps}\n'; exit 1;;
esac
