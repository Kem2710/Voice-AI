# V8C — Local Nginx reverse proxy

Prerequisites: V8B healthy, existing backup retained, project root ~/code/CD2, Compose v5.8.0 (or another release supporting !reset). Do not run dev servers or use docker compose down -v. No VPS or domain required.

## Stage 1

Run `bash deploy/v8c.sh stage1`. This starts only Nginx, using the existing cd2_internal network. It checks local proxy health, frontend, backend, OAuth status and callback path block. Your existing website stays at http://localhost:3000. Do not log in at port 8080 during this stage because the old frontend bundle uses port 3001 and backend Origin is still port 3000.

## Stage 2

1. In Google Cloud Console > Google Auth Platform > Clients, open your existing Web application OAuth client. Add this Authorized redirect URI (retain the old one): `http://localhost:8080/api/auth/oauth/google/callback`. If you also have JavaScript origins configured, you may add `http://localhost:8080`; the current server-side redirect flow does not require this origin. Do not paste secrets into chat.
2. Run `bash deploy/v8c.sh build`. It builds a separate Next.js production image with `NEXT_PUBLIC_API_URL=/api` (relative, same origin), leaving the running V8B image intact.
3. Confirm pending jobs = 0 in monitoring. Close old website tabs. Run `bash deploy/v8c.sh stage2`, type READY. The overlay removes direct published frontend/backend ports, leaves PostgreSQL private and n8n editor on 127.0.0.1:5678. Nginx is recreated after upstreams so DNS is refreshed.
4. Open http://localhost:8080 (use localhost, not 127.0.0.1, because CORS/Origin and OAuth use exact origins). Test with Chrome in a private window. Secure cookies are kept; localhost is the local browser exception. Test email/password and Google login separately. In DevTools Network, verify calls go to /api/... on localhost:8080. Test a synthetic/consented real dialogue audio file, four workflows, playback (including seeking), admin access and user access restrictions, monitoring and old data.
5. `bash deploy/v8c.sh ps` and `bash deploy/v8c.sh smoke` should pass. `curl -fsS http://localhost:5678/healthz` should still respond. A request to localhost:3000 or 3001 should fail to connect after the switch (unless an unrelated service is running).

No workflow re-import needed: PUBLIC_BACKEND_URL and host.docker.internal alias are unchanged; n8n-to-backend callbacks and signed audio requests remain internal. Callback paths are blocked at Nginx. `proxy_cookie_path` maps the OAuth state cookie from /auth/oauth to /api/auth/oauth. Nginx body limit 25 MiB allows the app's 20 MB file limit plus request overhead; the app's limit remains in effect. n8n editor remains local only; no proxy route to n8n is configured.

## Rollback

After all active analysis finishes, run `bash deploy/v8c.sh rollback` and type ROLLBACK. This removes only the proxy container and restores the V8B frontend/backend using their original configuration and images, retaining PostgreSQL, n8n, uploaded audio and current data. Open localhost:3000 again. This is not a restore of historical database contents. If a command fails, inspect `bash deploy/v8c.sh logs nginx` or `bash deploy/v8c.sh logs backend`. Do not use `down -v`, volume prune, or the V8B prepare step again.

## Limits and production work

Local rehearsal only, no TLS yet. The existing backend rate limiter uses req.ip and has no proxy trust configuration, so via Nginx users may share the proxy's rate limit. Before public deployment, restrict trusted proxies to the verified Nginx network/address, keep forwarded header sanitization, re-test limits, add HTTPS/domain configuration, review logging and security, rotate previously exposed credentials, pin verified image versions/digests, and keep n8n administration private. If app code has changed since the V7C source snapshot, verify API URLs and OAuth behavior again. The old UI error message may still mention port 3001; this does not change actual requests. No claim of live end-to-end validation is made by this patch.
