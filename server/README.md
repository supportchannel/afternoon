# Afternoon Server

Cloudflare Worker API for the Afternoon registry. This workspace is deployed independently from `web/`.

## Local development

```sh
npm install
npm run dev
```

The Worker exposes:

- `GET /health` — Worker and D1 binding status.
- `GET /v1/packages?q=...` — public package search.
- `GET /v1/packages/:owner/:name` — package metadata and versions.

Publishing and GitHub App authorization are deliberately not enabled yet. Do not treat the current read API as a complete registry.

## Create and initialize D1

```sh
npm run db:create
```

The D1 database is already configured in `wrangler.jsonc` with the `pm` binding. Apply the schema:

```sh
npm run db:migrate:local
npm run db:migrate:remote
```

For deployment:

```sh
npm run deploy
```

The Worker uses the D1 binding named `pm` (available in code as `env.pm`). No KV binding is configured.
