# Custos staff portal and cloud-only historical import

This is a staff-only, read-only player dossier extension, plus an owner-only historical import tool. It does not enable live Vulcan collection, Discord reports, case editing, bans, or account linking.

## Deployment order (browser only)
1. Review and merge the Mercurius Custos schema PR (migration `migrations/tabularium/0003_custos.sql`).
2. In Cloudflare, take a D1 backup/bookmark before applying the additive schema. Apply the schema using the Tabularium migrations GitHub Actions workflow from main (requires repository secrets CLOUDFLARE_API_TOKEN with D1 Edit access and CLOUDFLARE_ACCOUNT_ID), or use the Cloudflare D1 dashboard Console for romecraft-tabularium to execute the schema SQL. No local Wrangler is required. Do not paste historical log data into GitHub or Actions logs.
3. Merge this website PR after Worker typechecking passes. The existing Cloudflare Worker build deploys the API and staff portal with the additional TABULARIUM_DB binding. Verify the binding targets the existing production romecraft-tabularium database.
4. Sign in at https://panel.romecraft2.com as Owner. Player directory > Owner tools · Import historical Custos records. Select the private custos_private_history.json file provided separately and confirm. Wait for the verified counts; the same file may be retried if a batch fails. This writes production moderation data; do not test imports in a preview connected to production.
5. Choose a player > Custos. Only the existing owner, admin, moderator staff sessions are authorized; helpers, normal website accounts, and anonymous visitors cannot retrieve this endpoint. Historical username-only matches are separately counted, never used as evidence attributed to a UUID. Verified identity links are read only.

## Validation checklist
- Confirm 11 Custos tables and custos_violation_review exist in Tabularium (not minecraft-player-data).
- Confirm historical import counts 2392 violations, 34 enforcement records for the supplied source; the importer validates counts and fixed row formats and records batch audits.
- Test as anonymous (401), helper (403), moderator (read succeeds; import 403), Owner (read and explicit browser import), and normal website account (401).
- Verify player selection changes the UUID-scoped data. A player with no attributed detections may still have unverified username matches; show them separately.
- Confirm that missing schema is displayed as unavailable, not empty or zero. Check mobile layout and pagination. No IP addresses, password hashes, or raw debug context are returned.
- Imported timestamps retain server-local unknown timezone; imported enforcement action is unknown when not explicitly recorded in the source.
- The initial connection review threshold is ping >=200ms or TPS <18; this is context, not automatic evidence of innocence or guilt.
- Account-link records are not automatically created from current usernames; future verified linking should be shared across services, anchored on players.uuid.
