# RomeCraft II — in-game player data GUI (1.2.0)

## Deployment order
1. Review the feature branch and wait for both Worker validation and Paper build to pass.
2. Deploy the Worker from the feature branch using the existing worker/wrangler.jsonc and existing D1 binding and secrets. No new D1 migration or secret is required. The new routes use the existing GAME_SERVER_TOKEN. Do not expose this token to clients or commit it.
3. Download the RomeCraftPlayerData artifact from the successful Build Paper plugin workflow. Back up and replace the previous plugin JAR (do not leave both versions installed). Restart Paper 1.21.4 with Java 21.
4. Keep existing config.yml credentials. Optionally add:
   ```yaml
   gui:
     enabled: true
     cache-seconds: 60
   ```
5. Grant only intended staff the gui and view permissions through LuckPerms. Operators have access by default. History and refresh are independently grantable; admin grants all read-only controls and reload. The edit permission is reserved and enables no writes.

## Commands
- /playerdata or /pd — directory
- /pd <username-or-uuid> — exact match profile, otherwise matching directory
- /pd search <name-or-uuid> — substring search
- /pd refresh — clear GUI cache and reload directory
- /pd reload — reload plugin configuration and close GUI sessions

Search is command-based; clicking the compass clears the current search. Group and sort controls cycle through options. Online means currently connected to this Paper server; first/last seen reflect the existing database sync semantics, not session duration.

## Acceptance checks (staging)
- With a valid server token, GET /api/v1/server/players returns 28 records per page at most, plus total and groups. Test search, group, sorting, and pagination. GET /api/v1/server/players/<uuid>/history returns up to 30 metadata entries.
- Missing/invalid token returns 401 on both routes. No new write routes were added.
- Staff without gui or view cannot open the directory. Staff without history or refresh cannot use those controls. Non-admin cannot reload.
- Click profiles, browse custom fields and history, navigate pages; verify offline records.
- Attempt shift-click, drag, hotbar swaps, double-click, and dropping items from the GUI. Inventory contents must not be movable.
- Close the loading menu before a response arrives; it must not reopen. Simulate API outage; verify error and no server-thread blocking.
- Confirm /rcdata sync and existing placeholders still work.
- Nexo artwork and plugin-specific panels are deferred; standard Minecraft items are used in this version.
