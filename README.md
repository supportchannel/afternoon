# afternoon

A JavaScript-only package manager, but not dependent on Node.js.

Afternoon is organized as a monorepo with independent deployment roots.

## Repository layout

```text
/
├── web/       # Vue 3 + Vite frontend and Pages Functions; Cloudflare Pages root
└── server/    # Cloudflare Worker API + D1 schema
```

## Cloudflare Pages

Use the `web` directory as the Pages project's **Root directory**.

- Build command: `npm run build`
- Build output directory: `dist`
- The Pages Function proxies same-origin `/api/*` requests to the Worker.
- `web/public/_routes.json` limits Function invocation to API paths.

## Browser package loader

The browser runtime is maintained at `web/public/afternoon.js` and is served from:

`https://afternoon.devs.surf/afternoon.js`

Load the script in a browser page, then call `afternoon.load("publisher/package")` to resolve and import a published ES module. See the browser documentation in the web application for version selection, integrity verification, and package requirements.

## Cloudflare Workers

Deploy the API independently from `server/` with Wrangler. See [server/README.md](server/README.md) for D1 migrations, GitHub App configuration, and account authentication setup.

## License

Apache License 2.0. See [LICENSE](LICENSE).
