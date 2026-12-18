# Afternoon Server

Cloudflare Worker API for the Afternoon registry. This workspace is deployed independently from `web/`.

## Endpoints

- `GET /health` — checks the registry and account schema.
- `GET /v1/packages?q=...` — public package search.
- `GET /v1/packages/:owner/:name` — public package metadata and versions.
- `GET /auth/github` — starts GitHub App user authorization.
- `GET /auth/github/callback` — validates the OAuth state and PKCE exchange, then creates or finds an Afternoon account.
- `GET /auth/me` — returns the current Afternoon account.
- `POST /auth/logout` — revokes the current session.

## Account model

Afternoon accounts are independent of GitHub accounts. The first successful GitHub authorization creates an internal `users.id` beginning with `af_`. The GitHub numeric user ID is stored as an external identity in `auth_identities`; the mutable GitHub username is only profile data.

The GitHub access token is used only to retrieve the authenticated public profile and is not stored. Login sessions are random opaque tokens; only their SHA-256 hashes are stored in D1. OAuth state, browser nonce hashes, and PKCE verifiers are short-lived D1 records.

## D1 setup

The D1 database is configured in `wrangler.jsonc` with the `pm` binding. Apply pending migrations from this directory:

```sh
npm run db:migrate:remote
```

Migration `0003_accounts.sql` creates users, GitHub identities, sessions, and short-lived OAuth transactions.

## GitHub App configuration

Create a **GitHub App** (not a classic OAuth App) and configure:

- Homepage URL: `https://afternoon.devs.surf/`
- User authorization callback URL: `https://afternoon.devs.surf/api/auth/github/callback`
- Request no repository permissions for sign-in. GitHub App user authorization can read the authenticated user's public profile without repository access.

In Cloudflare Workers & Pages, open `afternoon-server` → Settings → Variables and Secrets:

- Add the non-secret variable `GITHUB_CLIENT_ID` with the GitHub App Client ID. `keep_vars` is enabled in `wrangler.jsonc` so this dashboard-managed variable is retained by Wrangler deployments.
- `APP_ORIGIN` is already declared in `wrangler.jsonc`.

For the Client Secret, create an account-level secret in Cloudflare Secrets Store. Add its binding to `wrangler.jsonc` under `secrets_store_secrets` using the Store ID and secret name; use `GITHUB_CLIENT_SECRET` as the binding name. This keeps the binding reproducible across deployments. The Worker supports the binding's asynchronous `.get()` method. Do not commit the Client Secret or put it in `vars`.

For local-only OAuth testing, a `GITHUB_CLIENT_SECRET` string binding is also supported. Keep local values in an ignored `.dev.vars` file.

## Same-origin API

The Pages site proxies `/api/*` to this Worker. This keeps OAuth callbacks and session cookies on `https://afternoon.devs.surf` instead of relying on third-party cookies between `pages.dev` and `workers.dev`.

The session cookie is host-only, `HttpOnly`, `Secure`, and `SameSite=Lax`. Logout is a same-origin POST checked against `APP_ORIGIN`.

After applying the migration and configuring the GitHub App bindings, deploy this Worker:

```sh
npm run deploy
```
