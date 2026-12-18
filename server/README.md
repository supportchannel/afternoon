# Afternoon Server

Cloudflare Worker API for the Afternoon registry. This workspace is deployed independently from `web/`.

## Local development

```sh
npm install
npm run dev
```

The Worker exposes:

- `GET /health` — checks the D1 binding and required registry schema.
- `GET /v1/packages?q=...` — public package search, with tagged packages before untagged packages.
- `GET /v1/packages/:owner/:name` — package metadata, explicit tags, and versions.

Publishing and GitHub App authorization are not enabled yet. Do not treat the current read API as a complete registry.

## D1 setup and migrations

The D1 database is configured in `wrangler.jsonc` with the `pm` binding.

Apply pending migrations:

```sh
npm run db:migrate:local
npm run db:migrate:remote
```

The `0002_package_tags.sql` migration adds the explicit `tags` field. Package visibility is separate from tags: a publicly visible package may have no tags. The API returns the explicit tags and a status light:

- `green` — one or more tags are present.
- `orange` — no tags are assigned.
- `red` — reserved for an error state.

`Reviewed` and `Verified` tags are derived from their corresponding review and GitHub verification records. `Public` is an explicit tag and is not inferred from `visibility = 'public'`.

## Deployment

After applying the remote migration, deploy the Worker:

```sh
npm run deploy
```

The Worker uses the D1 binding named `pm` (available in code as `env.pm`). No KV binding is configured.
