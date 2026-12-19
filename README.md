# afternoon

A general-purpose JavaScript package registry and publishing service, similar in purpose to npm, but with its own Registry, GitHub-based publishing workflow, and browser-native loader. Afternoon does not require Node.js at runtime.

Afternoon is not limited to console scripts, logging utilities, or any one package category. It is intended for reusable JavaScript libraries, frameworks, UI components, SDKs, adapters, application modules, developer tools, utilities, and other JavaScript software.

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

## Package distribution and browser loader

Afternoon stores package metadata and published version records. Package source files remain hosted by publishers and are referenced through each version's HTTPS entry URL. The built-in browser loader is one consumer integration; it does not define the scope of packages that can be published.


The browser runtime is maintained at `web/public/afternoon.js` and is served from:

`https://afternoon.devs.surf/afternoon.js`

Load the script in a browser page, then call `afternoon.load("publisher/package")` to synchronously resolve and execute a published classic browser script. Use `afternoon.loadModule("publisher/package")` for asynchronous ES module loading. The blocking loader is experimental because synchronous XHR can freeze the page; see the browser documentation for its restrictions.

## Cloudflare Workers

Deploy the API independently from `server/` with Wrangler. See [server/README.md](server/README.md) for D1 migrations, GitHub App configuration, and account authentication setup.

## License

Apache License 2.0. See [LICENSE](LICENSE).
