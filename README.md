# afternoon

A JavaScript-only package manager, but not dependent on Node.js.

Afternoon is organized as a monorepo with independent deployment roots.

## Repository layout

```text
/
├── web/       # Vue 3 + Vite frontend; Cloudflare Pages root
└── server/    # Cloudflare Worker API + D1 schema
```

## Cloudflare Pages

Use the `web` directory as the Pages project's **Root directory**.

- Build command: `npm run build`
- Build output directory: `dist`
- API origin: configure `VITE_API_BASE_URL`

## Cloudflare Workers

Deploy the API independently from `server/` with Wrangler. See [server/README.md](server/README.md) for D1 setup and migration commands.

## License

Apache License 2.0. See [LICENSE](LICENSE).
