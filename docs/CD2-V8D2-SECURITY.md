# CD2 V8D.2 – Local reverse-proxy hardening

Baseline: original V8C files from CD2-nginx-v8c.zip, V8D.1 preflight, V7C.1 backend/frontend. This package adds files only when extracted. Apply verifies SHA-256 of the original Nginx and Compose configuration; if either differs it stops. No database migration, image rebuild, workflow import or secret change. Nginx only is recreated. Existing V8C and V8D.1 scripts still use the same live paths.

## Apply

```bash
cd ~/code/CD2
unzip -o ~/Downloads/CD2-security-v8d2.zip
bash deploy/v8d2.sh apply
# type SECURITY after verifying no pending AI jobs and closing app tabs
bash deploy/v8d2.sh smoke
bash deploy/v8d2.sh log-status
```

The script saves original configs outside the repository under `~/.local/state/CD2-v8d2/`, validates Nginx inside Docker and attempts rollback on failure. If interrupted or rollback fails, use `bash deploy/v8d2.sh rollback` and type ROLLBACK. No `down -v`, no volume pruning. Do not run the original development servers.

## Limits

- API: 8 requests/s/IP sustained, 40 burst; auth-sensitive requests and upload POST: 10/min/IP each, 5 burst. Bursts permit immediate requests. 20 concurrent API requests per peer IP. The Docker bridge/local proxy may aggregate clients into one peer; do not trust arbitrary forwarded headers. Revisit trusted proxy/IP configuration and app limiter before public deployment (V7C backend has its own process-local 600/min and auth 12/15 min limits, currently potentially shared behind Nginx).
- Upload audio: Nginx allows 15 MiB request on `/api/calls` and `/api/calls/`, backend file limit remains 14 MiB in supplied V7C.1 source; other requests 1 MiB (backend JSON limit 512 KiB). Existing callback blocks and proxy paths, including OAuth cookie path mapping, unchanged. No request query logging; Nginx error log limited to critical events, not a guarantee that secrets never appear in logs.
- Header timeout 15s, keepalive 30s, upload/read/send timeouts 120s. Nginx json-file log rotation 10m × 3. Other four container log policies are inspected, not modified by this patch. Do not expose ports publicly yet. TLS, HSTS, trusted proxy handling, credential rotation, full restore, and full security assessment are not included.

## Manual acceptance

1. `bash deploy/v8d2.sh rate-test` (type TEST). It sends POST requests with empty JSON and no Origin/cookies to the local login endpoint; 403 expected until Nginx returns 429. No real passwords. Allow about one minute for the Nginx auth bucket to drain before testing real login. Other clients may share the bucket.
2. At http://localhost:8080 use incognito for normal login and Google OAuth login, profile, logout. Test a USER cannot access admin API or another user's audio/call; an Admin can access intended resources.
3. Play an existing audio, seek to a different position, upload a new synthetic/sample audio with actual conversation and select all four AI flows. Confirm four successful results, audio playback, monitoring and n8n executions. Verify old records retained. No real private audio needed.
4. `bash deploy/v8d2.sh smoke` expects HTTP 200 frontend/backend, blocked callbacks 404, oversized request 413, n8n healthy, Nginx rotation pass. `bash deploy/v8d.sh preflight` verifies local health and port isolation again.
5. Rotate the previously exposed Google OAuth client secret (new secret in Google Cloud, update backend/.env locally, recreate backend using V8C Compose configuration; retest Google, then disable old secret). Rotate database credential with coordinated PostgreSQL role and config update before public deployment; do not change only the env file. Never send secrets or backup archives to chat or GitHub. A fresh private backup is needed after credential rotation.

## Verification of package

Shell syntax validated with `bash -n`. Nginx 1.26.3 configuration syntax and isolated mock HTTP tests passed (upstream routing and query preservation, callback 404, oversized upload 413, authentication and upload rate limits 429). Docker and live CD2, Google and actual n8n workflows were not run in the packaging environment; user-side tests required.
