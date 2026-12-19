# Afternoon Web

Vue 3 + Vite frontend for Afternoon, a general-purpose JavaScript package registry and publishing service. The site provides package discovery, publisher workflows, and technical documentation; it is not a console-script or logging-package directory.

## Local development

```sh
npm install
npm run dev
```

Vite proxies `/api/*` to the deployed Afternoon Worker during local development.

## Production build

```sh
npm run build
npm run preview
```

## Cloudflare Pages

Connect this repository to a Pages project and configure:

- Root directory: `web`
- Build command: `npm run build`
- Build output directory: `dist`
- Node.js compatibility: Node 22.12+ (or 20.19+)

The Pages Function at `functions/api/[[path]].js` proxies same-origin `/api/*` requests to `afternoon-server`. The `public/_routes.json` file keeps static assets outside the Functions route.

The account UI uses the same-origin API for GitHub sign-in and session checks. The OAuth callback is `https://afternoon.devs.surf/api/auth/github/callback`.

Bootstrap 2.3.2 is used for the requested legacy UI foundation; the application behavior is Vue 3.
