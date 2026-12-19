# Afternoon Server

Cloudflare Worker API for the Afternoon registry. This workspace is deployed independently from `web/`.

## Endpoints

- `GET /health` — checks the registry and account schema.
- `GET /v1/packages?q=...` — public package search.
- `GET /v1/packages/:owner/:name` — public package metadata and versions.
- `GET /v1/my/packages` — packages in the signed-in publisher namespace.
- `GET /publisher/github/status` — GitHub Publisher installations and selected repositories for the signed-in account.
- `POST /v1/packages` — register a package and publish its first version.
- `POST /v1/packages/:owner/:name/versions` — publish a new version of an owned package.
- `DELETE /v1/packages/:owner/:name/versions/:version` — delete one version from an owned package, as long as another version remains.
- `DELETE /v1/packages/:owner/:name` — delete an owned package and its versions. Deletion is blocked while another package depends on it.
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

## GitHub Publisher App

The authenticated installation flow starts at `GET /publisher/github/install`. It creates a short-lived, single-use state value tied to the current Afternoon user and redirects to GitHub's installation URL. GitHub returns that state to the Setup URL; the Worker consumes it before linking the installation. Do not send users directly to the GitHub installation URL if the installation needs to be associated with an Afternoon account.

The Publisher GitHub App is separate from the GitHub App used for Afternoon account sign-in.

Configure the Publisher App with:

- Homepage URL: `https://afternoon.devs.surf/`
- Redirect URI: leave empty; the Publisher App does not use user OAuth authorization.
- Setup URL: `https://afternoon.devs.surf/api/publisher/github/setup`
- Webhook URL: `https://afternoon.devs.surf/api/webhooks/github/publisher`
- Installation target: Any account.
- Request user authorization during installation: disabled.
- Device Flow: disabled.
- Repository permissions: Contents read-only; Metadata is the required baseline permission. The App reads and verifies repository access; it does not push changes.
- Webhook events: Push, Release, and Repository. Installation and installation-repositories lifecycle events are also handled by the GitHub App webhook endpoint.

The installation-start endpoint requires an active Afternoon account session. The setup endpoint also requires that session and a matching, unexpired, single-use state value. After GitHub redirects the installer to the Setup URL, the Worker verifies the installation with an App JWT, creates an installation token, retrieves the repositories selected for that installation, and associates the installation with the signed-in Afternoon user.

The webhook endpoint verifies `X-Hub-Signature-256` against the raw request body before processing an event. It de-duplicates deliveries by `X-GitHub-Delivery`, tracks installation and repository changes, and records push/release activity.

Package owners can delete individual versions while retaining at least one version, or delete the entire package. Package deletion is rejected while another package references it as a dependency. Deleting a registry record never deletes the linked GitHub repository or its files.

Package publishing requires an active Afternoon session and a repository available to a Publisher installation linked to that session. Before every publication, the Worker mints a repository-scoped installation token, confirms the repository with GitHub, and records the default branch commit SHA. Package namespaces come from the signed-in GitHub username. The Publisher App has read-only Contents permission; Afternoon stores external HTTPS entry URLs and does not write to GitHub or host package files.

### Publisher D1 migration and secrets

Apply `0004_publisher.sql` after the account migration:

```sh
npm run db:migrate:remote
```

After creating the Publisher GitHub App, configure these Worker values:

- `GITHUB_PUBLISHER_APP_ID`: the numeric App ID, as a non-secret variable.
- `GITHUB_PUBLISHER_APP_SLUG`: the GitHub App URL slug (normally `afternoon-publisher`), as a non-secret variable.
- `GITHUB_PUBLISHER_PRIVATE_KEY`: the downloaded GitHub App private key PEM, stored as a secret.
- `GITHUB_PUBLISHER_WEBHOOK_SECRET`: a long random webhook secret, stored as a secret and entered in the GitHub App webhook settings.

Do not reuse the account-login App's Client Secret or private key for Publisher. The Publisher flow uses its own App ID and private key to mint short-lived JWTs and installation access tokens. Keep the webhook secret separate as well.

The setup and webhook handlers are implemented in the Worker, but GitHub installation access remains unavailable until the App is created, its credentials are configured, and the D1 migration is applied.

## Same-origin API

The Pages site proxies `/api/*` to this Worker. This keeps OAuth callbacks and session cookies on `https://afternoon.devs.surf` instead of relying on third-party cookies between `pages.dev` and `workers.dev`.

The session cookie is host-only, `HttpOnly`, `Secure`, and `SameSite=Lax`. Logout is a same-origin POST checked against `APP_ORIGIN`.

After applying the migration and configuring the GitHub App bindings, deploy this Worker:

```sh
npm run deploy
```


## Automatic package signing

Every new package version is fetched by the Worker at publication time, limited to 2 MiB, hashed with SHA-256, and signed with the Afternoon RSA signing key. The publisher does not submit an integrity value or a signature. Entry URLs must be public HTTPS URLs and must not redirect.

The Worker reads a PKCS#8 RSA private key from the Cloudflare Secret Store binding `AFTERNOON_PACKAGE_SIGNING_KEY`. Create a Secret Store entry named `AFTERNOON_PACKAGE_SIGNING_KEY` in the store already referenced by `wrangler.jsonc`. For the configured store, use `npx wrangler secrets-store secret create 81eba4a0c7694abbac59a91fdae5f2e5 --name AFTERNOON_PACKAGE_SIGNING_KEY --scopes workers --remote` and paste the deployment's private PEM when prompted. Never commit the private key to Git.

The loader pins the matching public key and verifies the signed package manifest and file hash. Its persistent local cache is only a fallback when network access fails; online loads always fetch the selected entry again and replace the cached copy after successful verification. The classic loader adds a cache-busting query parameter to package entry URLs to avoid stale browser HTTP cache responses.

Apply migration `0005_package_signatures.sql` before deploying the updated Worker.
