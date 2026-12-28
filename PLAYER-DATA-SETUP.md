# RomeCraft Player Data — Browser-only deployment

This repository also contains an Astro website at its root. **Do not change the root website's deployment configuration to deploy the player API.** The player API is a separate Cloudflare Worker in `worker/`; the Minecraft plugin is in `paper-plugin/`.

## Existing Cloudflare resources
- Worker: `minecraft-data-api`
- D1 database: `minecraft-player-data`
- Worker D1 binding: `PLAYER_DB`
- Database ID: `54c5cd70-3d63-4920-b67c-850085ab20f1`
- API: `api.romecraft2.com`
- Desired second Worker domain: `panel.romecraft2.com`

## Database (Cloudflare browser dashboard)
In Cloudflare > Storage & databases > D1 > `minecraft-player-data` > Console, paste and run the SQL from `worker/migrations/0001_initial.sql` once. Back up any preexisting data before schema changes. The script creates tables if absent. It does not delete rows.

## Worker secrets
In Cloudflare > Workers & Pages > `minecraft-data-api` > Settings > Variables and Secrets, add **encrypted Secrets** named:
- `ADMIN_PASSWORD`: unique strong login password.
- `GAME_SERVER_TOKEN`: a separate long, random token for the Minecraft plugin.

Do not commit tokens or passwords to GitHub. This repository is public.

## Deploy from GitHub
Connect this repository to the **existing** `minecraft-data-api` Worker through Cloudflare Workers Builds.
- Root directory: `worker`
- Build command: `npm install && npm run typecheck`
- Deploy command: `npx wrangler deploy`

Do not connect the repository root to this Worker; that would use the Astro website's `wrangler.json` instead.

Attach `panel.romecraft2.com` as a second custom domain for the **same** Worker. The Worker serves its dashboard at `/` and API at `/api/*`. Open `https://panel.romecraft2.com/` to log in, or use the existing API domain as the dashboard URL until the panel domain is available.

## Paper plugin (GitHub Actions)
GitHub Actions automatically builds Java 21 plugin code when `paper-plugin/` changes. Open the repository > Actions > **Build Paper plugin** > most recent successful run > Artifacts > `RomeCraftPlayerData`. Download the artifact ZIP and extract `romecraft-player-data-1.0.0.jar` into your Paper server's `plugins/` directory.

Start the Minecraft server once to create `plugins/RomeCraftPlayerData/config.yml`. Set `api.server-token` to the same secret value as `GAME_SERVER_TOKEN`, then restart. The game server makes outgoing HTTPS requests to Cloudflare; your laptop is not involved.

## PlaceholderAPI
If PlaceholderAPI is installed, use:
- `%romecraft_name%`
- `%romecraft_uuid%`
- `%romecraft_field_class%` for custom key `class`.

Placeholders are served from the in-memory cache after player join or `/rcdata sync` (they do not trigger per-placeholder network requests).

## API contract
Admin cookie routes: `POST /api/admin/login`, `GET /api/admin/me`, `POST /api/admin/logout`, `GET /api/admin/players?search=`, `GET /api/admin/players/:uuid`, `PUT /api/admin/players/:uuid/profile`, `PUT/DELETE /api/admin/players/:uuid/fields/:key`.

Server bearer-token routes: `POST /api/v1/server/players/upsert`, `GET/PATCH /api/v1/server/players/:uuid`, `PUT/DELETE /api/v1/server/players/:uuid/fields/:key`.

`GET /api/health` is public.

## Caveats
This is initial integration code, not yet production-verified on your Cloudflare account or your Paper server. Test authentication and backups before entering real player data. Admin writes are cloud-authoritative; the Paper plugin refreshes its cache on join or manual sync. MythicMobs and Typewriter adapters are not included.

## Nexo placeholders
Install Nexo and PlaceholderAPI on Paper. Existing RomeCraft placeholders remain unchanged. Use `%romecraft_nexo_heart%` for a configured glyph named heart, `%romecraft_nexo_shift_-8%` for spacing, or `%romecraft_nexo_pack_hash%` for the resource pack hash. Native Nexo placeholders also work directly. Set a player custom field such as `rank_icon` to a Nexo glyph ID (not a full placeholder) and use `%romecraft_glyph_field_rank_icon%` to resolve it dynamically from the cached player data. Only use public display fields. Missing Nexo or unresolved placeholders return an empty string. Custom-font glyphs may return a MiniMessage glyph tag, which requires a compatible display plugin. No Worker or D1 migration is required.

Test on a staging server: join and sync, then run `/papi parse me %romecraft_nexo_heart%` and compare with `/papi parse me %nexo_heart%` (substitute an existing glyph). Test the field placeholder after setting the field and syncing. Restart without Nexo and verify regular RomeCraft placeholders still work.

## Player integration placeholders
The RomeCraft expansion provides live, read-only aliases for Towny (town, nation, town_rank, nation_rank, citizenship, title, surname), Vault (balance), AuraSkills (power, mana, mana_max, skill_<id>), AdvancedSeasons (season, temperature, year_day), LuckPerms (prefix, suffix), and CMI (playtime). Use the form %romecraft_town% or %romecraft_skill_farming%. Vault and LuckPerms may require their PAPI eCloud expansions.

For configured quests and other supported providers, use %romecraft_papi_<native placeholder without percent signs>%. Examples: %romecraft_papi_betonquest_myquest:point.reputation.amount%, %romecraft_papi_typewriter_ENTRY_ID%, %romecraft_papi_auraskills_xp_farming%. The provider must register its own PAPI expansion; the bridge does not invent provider placeholders. The allowed provider identifiers are defined in RomePlaceholder.java. Unsupported, missing or unresolved placeholders return blank. Do not expose private facts or balances in public displays. This feature does not sync these values to the cloud database.

Staging: compare each alias with its native PAPI placeholder using /papi parse me, verify a missing provider returns blank, and test existing name, uuid, field and Nexo placeholders. Test on the server thread; third-party expansions may not support asynchronous callers. Version-specific providers must be verified individually.
