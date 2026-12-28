# RomeCraft public website deployment

This public Astro website is **static** and deploys through Cloudflare Workers Static Assets. Its Worker name is `romecraft-website`. The `minecraft-data-api` Worker, D1 database, and admin dashboard are a **separate** application in `worker/`.

## Why there is no Worker entrypoint

The public website does not use server-side rendering or API routes. Astro builds static HTML, CSS and assets into `dist/`. The root `wrangler.json` intentionally uses `assets.directory: "./dist"` and has **no** `main` entrypoint. The old Astro starter config incorrectly referenced `dist/_worker.js/index.js`, which doesn't exist for a static Astro build.

## Browser-based deployment

1. Wait until the **Build RomeCraft website** GitHub check passes.
2. Merge the draft PR after review.
3. In Cloudflare Workers, connect repository `Atexur99/romecraft-website` to the Worker named `romecraft-website` (create it only if necessary).
4. Select the `main` branch; root directory is the repository root.
5. Build command: `npm ci && npm run build`.
6. Deploy command: `npx wrangler deploy`.
7. Connect `romecraft2.com` as a custom domain to `romecraft-website`.

**Keep the API separate**: the existing `minecraft-data-api` Worker should use repository subdirectory `worker/` and custom domains `api.romecraft2.com` and `panel.romecraft2.com`. Refer to `PLAYER-DATA-SETUP.md`.

No database migration or admin secret is needed to deploy the *public website*. The panel link will not function until the separate API/Panel Worker is deployed.

## Website content status

Public content describes RomeCraft as in development. No opening date, public server IP, or player counts are claimed.
