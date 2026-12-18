# Afternoon Web

Vue 3 + Vite frontend for the Afternoon package registry.

## Local development

```sh
npm install
npm run dev
```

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

The frontend defaults to `https://afternoon-server.supportchannel.workers.dev` for the Registry API. Set `VITE_API_BASE_URL` only when overriding that endpoint. The registry UI intentionally does not fabricate package data.

Bootstrap 2.3.2 is used for the requested legacy UI foundation; the application behavior is Vue 3.
