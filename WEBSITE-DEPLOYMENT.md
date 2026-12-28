# RomeCraft website deployment

The website at the repository root is an Astro project; its Cloudflare Worker name is `romecraft-website` as configured in the root `wrangler.json`.

This is **distinct** from the player-data API Worker in `worker/` named `minecraft-data-api`.

## Deploy with Cloudflare Workers Builds (browser only)

1. In Cloudflare, open the **romecraft-website** Worker (create it only if no such Worker exists).
2. Connect GitHub repository `Atexur99/romecraft-website`.
3. Select the main branch after the changes have been reviewed and merged.
4. Set root directory to the repository root (`/`).
5. Set build command to `npm ci && npm run build`.
6. Set deploy command to `npx wrangler deploy`.
7. Attach `romecraft2.com` as a custom domain to **romecraft-website** (not to `minecraft-data-api`).

For the API Worker, use separate Cloudflare Builds settings (root directory `worker`, Worker name `minecraft-data-api`). Review `PLAYER-DATA-SETUP.md`.

The public site links to `panel.romecraft2.com`, which will only work after the admin Worker and its custom domain have been deployed and configured.

## Editorial status

The site intentionally presents RomeCraft as **in development**. It does not advertise a server IP, player count, Discord invitation, launch date, or online status until those have been confirmed.

## Old blog template

Existing blog template content is retained in `src/content/blog/` and the `src/pages/blog/` routes for now but removed from the main navigation. It can be replaced with actual server news later. Nothing here should be taken as a live deployment confirmation.
