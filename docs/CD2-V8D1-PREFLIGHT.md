# V8D.1 — Production preflight and backup

For the local V8C stage 2 stack only. This patch adds two new files. It does not change existing Docker Compose, Nginx, application or workflow configuration. No domain or VPS yet.

From ~/code/CD2:

```bash
bash deploy/v8d.sh preflight
```

All five containers must be healthy with unless-stopped restart policy. PostgreSQL, backend, frontend have no published ports; Nginx and n8n are loopback-only. The existing V8C smoke checks and n8n health endpoint must pass. A warning on Git tracking, secret permissions or Docker boot status must be reviewed. Check available disk space before backup. Do not share .env or output of docker compose config / full docker inspect.

If Docker is disabled at boot, use `sudo systemctl enable docker` (not restart). Protect .env and .env.local with chmod 600 if present. Review Git tracking before pushing; ignore rules alone do not remove tracked files or history. Rotate exposed OAuth and database credentials before public deployment; do not simply change DB_PASS because existing PostgreSQL volumes retain the old database role password. Do not change the n8n encryption key without a tested migration.

Before backing up, test fresh Google login at localhost:8080, email/password, user isolation and audio playback. Use synthetic or consented call audio, not customer recordings for demonstration. Ensure no pending AI runs and no running n8n executions, then close browser tabs. Run:

```bash
bash deploy/v8d.sh backup
```

Type BACKUP to confirm downtime. The script stops Nginx first, then backend and n8n; PostgreSQL stays up. It creates a private dated backup in $HOME, saves a PostgreSQL custom dump, an offline n8n volume archive (including credential encryption key if stored there), uploads, local configuration and image IDs/digests. It restarts the existing services and checks archives, hashes and proxy health. It does not copy the full source or Docker image layers; retain your source separately. Archives are sensitive, unencrypted, and should not be uploaded to chat or Git; use encrypted off-device storage. Do not delete the earlier V8B backup. A status of VERIFIED_ARCHIVES_NOT_RESTORED means archive checks passed, not that a real restore has succeeded. A later stage must restore into isolated test resources before production. If interrupted by SIGKILL or power loss, automatic recovery may not run.

If restart fails, from the same project root, after ensuring no dev servers are running:

```bash
export CD2_UID="$(id -u)" CD2_GID="$(id -g)"
docker compose --project-name cd2 --env-file backend/.env -f compose.v8b.yml -f compose.v8c.yml -f compose.v8c-app.yml up -d --no-recreate --no-build --pull never --wait --wait-timeout 240
bash deploy/v8c.sh smoke
```

Never run down -v, volume prune, or V8B prepare again. Do not restore over the live database. For V8D.2, verify actual backend proxy trust / per-client rate limits, restrict callback routes, rotate secrets, and pin verified images before public deployment. HTTPS and domain changes are later stages.
