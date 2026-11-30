# CD2 V4 — OAuth (development)

Requires V3 and V3.1 CSS fix. Back up source and PostgreSQL first. No new npm packages. Do not overwrite the existing backend/.env; append only missing variables. Never commit secrets.

```dotenv
FRONTEND_ORIGIN=http://localhost:3000
OAUTH_BACKEND_ORIGIN=http://localhost:3001
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
FACEBOOK_CLIENT_ID=
FACEBOOK_CLIENT_SECRET=
FACEBOOK_GRAPH_VERSION=v27.0
```

Google: create a Web application OAuth client in Google Auth Platform. Configure consent, test users (if testing), authorized JavaScript origin http://localhost:3000 and exact redirect URI http://localhost:3001/auth/oauth/google/callback. Paste the client ID and secret into backend/.env. Restart backend. Provider status is GET http://localhost:3001/auth/oauth/status. The social buttons stay disabled until both variables for the provider are nonempty (this does not prove credentials are valid).

Facebook: create an app with Facebook Login in the Meta developer dashboard, if eligible. Configure its app ID and app secret as FACEBOOK_CLIENT_ID and FACEBOOK_CLIENT_SECRET. Use the Graph API version available for your app. Register exact callback URI (http://localhost:3001/auth/oauth/facebook/callback for local tests if accepted). If the dashboard requires HTTPS, leave Facebook disabled until you have an HTTPS deployment or a legitimate HTTPS development setup. App roles, privacy disclosures and approval may be required before public use. Do not bypass provider eligibility or approval requirements.

New provider accounts use USER. Existing email collisions are refused. To link a social identity to a local account, sign in with the current password first, visit Profile, enter the current password in the login methods card, and choose Link. Login uses the provider's stable subject, not email matching. Provider tokens are not stored. Google requires email_verified; Facebook requires an email for new account creation but its email is not treated as verified ownership. Existing linked Facebook accounts can log in without a fresh email. Existing avatars remain intact; social profile pictures are not imported in this version. Social-only users cannot set a local password or link a second provider yet; recovery and unlinking are not included. Existing local password login remains supported. 

## Tests
- Before configuring providers, normal email/password login should still work; both buttons should be disabled.
- Verify status after configuration, then link Google to a local test account from Profile. Log out, sign in with Google, confirm identical account ID, role and data. Do not first link a privileged account until you have tested a USER.
- Use a different Google account with a new email to register; confirm role USER and empty Dashboard.
- Try a provider account with an existing email but no link: collision should be rejected.
- Cancel the consent screen, try invalid callback state, replay a callback: none should create sessions.
- Verify locked accounts cannot sign in and n8n still processes a test call.
- For production: HTTPS, correct same-site frontend/backend setup, reverse proxy, provider review, migration strategy, rate limiting, independent tests and privacy disclosure are still required.

Validation: TypeScript/TSX transpilation only. No full dependency build, database or live provider test in this environment.
