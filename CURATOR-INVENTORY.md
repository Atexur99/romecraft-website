# Curator live plugin inventory (Player Data Framework 1.3.2)

This update adds read-only telemetry to the existing Paper plugin: Minecraft and Paper versions, installed plugin names and versions, enabled state, and hard dependencies. It sends a snapshot during the existing periodic sync even when no players are online. No player information is included in the inventory payload, and Curator cannot send commands or modify plugins.

## Deploy
1. Merge this PR after Java 21 Maven build and Worker typecheck/dry-run pass. Deploy the minecraft-data-api Worker.
2. From the website repository's worker directory, review D1 migration status, then run `npx wrangler d1 migrations apply minecraft-player-data --remote`. Migration 0008 creates only server_plugin_inventory; review any other pending migrations first.
3. Generate a unique strong random token locally (e.g. openssl rand -hex 32). Set it as an encrypted runtime secret called CURATOR_READ_TOKEN in both minecraft-data-api and romecraft-mercurius. Do not reuse GAME_SERVER_TOKEN or paste the secret into Discord, source files or chat. Leave existing game server token unchanged. The read token grants only the inventory GET route and cannot write player data.
4. Download the successful Build Paper plugin Actions artifact from the main branch, extract the JAR, stop Paper, back up the current plugin JAR and config, remove the old JAR and install the 1.3.2 JAR. Keep config.yml and the existing API server token. Start Paper and run /rcdata inventory as an administrator or console to synchronize immediately; automatic sync also runs after 100 ticks and on the existing interval.
5. Trigger Mercurius Curator test in Cloudflare. It should say "live inventory" and show the actual Minecraft version, plugin count and unmapped release-source count. If the API or snapshot is unavailable or older than 30 minutes, Curator labels fallback data as not live.

## API contract
POST /api/v1/server/plugin-inventory uses existing GAME_SERVER_TOKEN. Payload: minecraft, paper, plugins array of {name,version,enabled,dependencies}. The API validates fields, replaces the previous singleton inventory atomically, and timestamps receipt server-side.
GET /api/v1/curator/inventory requires the separate CURATOR_READ_TOKEN. No public access or player records; response includes ok, receivedAt, minecraft, paper, plugins. No server commands or downloads are implemented. The snapshot is not an inventory of plugin JARs that failed to load; it is the Paper plugin manager's loaded inventory.
