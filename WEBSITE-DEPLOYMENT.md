# RomeCraft website deployment

The website lives in the repository root and uses the Astro framework. Its Cloudflare Worker is named `romecraft-website` in the root `wrangler.json`. This must be kept **separate** from `minecraft-data-api` in `worker/`.

## Deploy the website in the Cloudflare browser

1. In Cloudflare Workers, select the existing `romecraft-website` Worker if it exists; otherwise create one with that name.
2. Connect GitHub repository `Atexur99/romecraft-website`.
3. Use `main` after the draft pull request has passed build checks and been merged.
4. Root directory: repository root (`/`).
5. Build command: `npm ci && npm run build`.
6. Deploy command: `npx wrangler deploy`.
7. Set the Worker custom domain to `romecraft2.com`.

**API deployment is separate**: use the existing `minecraft-data-api` Worker, point its GitHub Builds root directory to `worker/`, and keep `api.romecraft2.com` and `panel.romecraft2.com` on that API Worker. See `PLAYER-DATA-SETUP.md`.

Do not configure both Workers to claim the same domain. Neither deploying the website nor merging its GitHub changes initializes the D1 database.

## Editorial status

The public pages deliberately describe RomeCraft as **in development**. They do not advertise an unconfirmed IP address, opening date, Discord link, or online player counts.

The old Astro blog content remains in `src/content/blog` as reference material but its individual template post route is removed. The `/blog` page is now a neutral Updates landing page.

## Verification

The workflow `.github/workflows/check-website.yml` runs `npm ci`, builds Astro, and runs a Wrangler dry-run. It does not publish the website. A successful build still requires a correctly configured Cloudflare Worker and domain.
