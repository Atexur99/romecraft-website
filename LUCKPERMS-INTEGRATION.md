# RomeCraft LuckPerms and player directory integration

This release introduces **RomeCraftPlayerData 1.1.0** for Paper 1.21.4.

## What is collected

- Minecraft UUID, name, first join and last seen are still synchronized by RomeCraftPlayerData.
- When LuckPerms is enabled, each player's **primary group** is recorded in the persistent JSON field `permissions.primary_group`.
- Initial synchronization occurs at player join and via `/rcdata sync` (or `/rcdata sync <online name>` for administrators).
- LuckPerms user-data recalculation events update the group for online players.
- If LuckPerms is not installed, the plugin continues to work without group synchronization.
- Group values are a read-only snapshot in the web dashboard. Use **LuckPerms** to actually assign or change ranks. Editing a group in the web dashboard is blocked by the API.

## Install on HeavyNode

1. In GitHub Actions, choose the latest successful **Build Paper plugin** run and download the `RomeCraftPlayerData` artifact.
2. Extract `romecraft-player-data-1.1.0.jar`.
3. Stop the Paper server. Remove the **old RomeCraftPlayerData JAR** from `plugins/` and upload the new one. Do not delete `plugins/RomeCraftPlayerData/config.yml`.
4. Confirm LuckPerms is installed and enabled; start the server.
5. Join the server or run `/rcdata sync <online-player>` as an administrator to populate a player's group.

The existing secret in `plugins/RomeCraftPlayerData/config.yml` should remain unchanged.

## Dashboard

Visit `https://panel.romecraft2.com/`. The player directory supports:
- Search by Minecraft username or UUID.
- Filter by LuckPerms primary group, or show players whose groups have not been synced.
- Case-insensitive alphabetical sorting A–Z / Z–A.
- First-joined and last-seen sorting (ascending / descending).
- Page through all matching players, 50 at a time, instead of a fixed 100-player limit.
- A player detail view showing group, UUID, join dates, JSON fields and audit history.

Group values for players who have not rejoined since the upgrade will remain **Not synced** until the new plugin syncs them.

## Deployment

The website root, the `worker/` Cloudflare Worker and the `paper-plugin/` Java plugin are separate deployable projects. The admin dashboard and API are deployed together by `minecraft-data-api`. The Paper plugin must be downloaded and installed on HeavyNode separately.

The existing D1 schema does **not** require a migration for this feature. Group information uses the existing `player_fields` table.
