# V8D.3A — HTTPS localhost rehearsal

Baseline: V8D.2 (hardened V8C), V8B Compose, V7C.1 source snapshot and V8A/V8C images. This patch adds three files; it does not overwrite any old configuration. It does not migrate or restore data. PostgreSQL, n8n, uploads and frontend image are unchanged. Backend and nginx are recreated during apply/rollback. No VPS/domain, public port, Let's Encrypt or HSTS at this stage. All published ports remain bound to loopback. n8n editor stays at HTTP localhost:5678 and its internal callback alias stays unchanged.

## Apply

1. `cd ~/code/CD2` and verify `bash deploy/v8d2.sh smoke` and `bash deploy/v8d.sh preflight`. Keep the V8D.1 private backup; verify no pending workflows before switching. Do not start npm dev servers.
2. Install local certificate tools: `sudo apt update` then `sudo apt install mkcert libnss3-tools`. If the package is unavailable, stop and consult https://github.com/FiloSottile/mkcert rather than bypassing certificate validation. Run `bash deploy/v8d3.sh cert` as your normal user. mkcert installs a local CA in the machine/browser trust store and generates a localhost certificate. Only do this on your own development machine; never share the rootCA-key.pem, leaf private key or backup. The leaf files are outside Git under `~/.local/share/CD2-v8d3/tls/`; the CA resides under `mkcert -CAROOT`. Restart browser after installing trust. Do not add the CA to a VPS or public client device.
3. Google Cloud Console > Google Auth Platform > Clients > existing Web app: add `https://localhost:8443/api/auth/oauth/google/callback` under Authorized redirect URIs. Retain HTTP URI for rollback. Optionally add `https://localhost:8443` under Authorized JavaScript origins (not needed for existing server-side OAuth). Save. Existing Facebook provider remains unconfigured. Do not share secrets.
4. Close old app tabs, confirm monitoring has zero pending jobs and n8n no running executions. Run `bash deploy/v8d3.sh apply`, type HTTPS. The script validates baseline hashes, cert and Compose config, tests Nginx, recreates backend/nginx and attempts rollback if checks fail. Existing V8D.2 files remain intact. It uses an additional Compose overlay and preserves the same project/volume names.
5. Open **https://localhost:8443** in an incognito browser window. Check there is no certificate error. HTTP `http://localhost:8080` redirects to HTTPS (except internal health path). Do not manually submit credentials via HTTP. Use `localhost` not 127.0.0.1. Run `bash deploy/v8d3.sh smoke` and `bash deploy/v8d3.sh ps`.

## Acceptance tests

- HTTP redirect 308 to HTTPS preserves path/query; TLS verified against local CA (no curl -k); frontend and backend 200; OAuth status; analysis/call internal callbacks 404, oversized upload 413; all five containers healthy; nginx log rotation retained.
- Normal login and Google login separately, then logout. DevTools Network requests should use `https://localhost:8443/api/...`; inspect cookie flags only (HttpOnly, Secure, SameSite), never share values. Google callback must succeed, not just provider status. Test USER cannot view admin API or others' calls/audio; ADMIN can see intended records.
- Play existing audio and seek; upload a synthetic real-dialogue file within the 14 MiB backend limit, select four flows, check all complete with actual results. Confirm n8n executions and monitoring; data remains present after service recreation.
- `bash deploy/v8d3.sh logs nginx` or `bash deploy/v8d3.sh logs backend` for diagnosis. Avoid pasting sensitive logs. The old HTTP smoke/preflight/backup scripts are tied to V8D.2; do not run them while V8D.3 is active. For a fresh backup using the old script, first rollback with no active jobs, then run V8D.1 backup. Do not run bare compose up or down -v or prune volumes. After reboot, use `bash deploy/v8d3.sh ps` / `smoke`; if services do not recover, inspect before recreating.

## Rollback

When all jobs finish, run `bash deploy/v8d3.sh rollback`, type ROLLBACK. It uses the intact V8D.2 files and recreates backend and nginx only. Access http://localhost:8080 again. It retains data. If interrupted mid-apply use the same rollback. Local CA installation is not reversed by this command; if intentionally removing trust use `mkcert -uninstall` (may affect other local certificates signed by the same CA). The new Google redirect URI can remain for future testing. Never delete data volumes.

## Remaining public deployment work

Local CA certificate is not a public certificate. Use real DNS, public TLS and automated renewal on the VPS; firewall, trusted proxy/client-IP handling (current NestJS limiter may share proxy IP), credential rotation (including previously exposed Google client secret and coordinated database credential), pin verified images, full backup restore rehearsal, all-service log rotation, and production security verification remain. No HSTS on localhost because it may interfere with other local services. Do not expose n8n editor or database publicly. A certificate expiry check is included, but local renewal is manual, not ACME.

## Package verification

Bash syntax and YAML structure (custom Compose tag parsed) checked. Nginx 1.26.3 syntax checked with local test cert and substituted ports/upstream addresses; mock HTTPS requests returned 200 frontend/backend and health, HTTP 308, callback 404, oversized upload 413. Initial mock upstreams were not ready (502); rerun after readiness returned 200. Docker engine/Compose live execution, mkcert trust on user Ubuntu, actual Google OAuth and four n8n flows were not tested in the packaging environment.
