# RomeCraft Atlas 0.1.0

Independent RomeCraft II implementation of periodic settlement symbols, inspired by [Dynmap-Towny](https://github.com/TownyAdvanced/Dynmap-Towny). Uses Towny and Dynmap public APIs as provided dependencies; no upstream plugin source is copied or bundled. Upstream attribution is retained here.

## Scope and default behavior
- Paper 1.21.4 / Java 21 target matching the player-data plugin. Compile against the Towny 0.100.4.0 and Dynmap API 2.5 coordinates from the upstream add-on build; actual installed versions and runtime compatibility still require a staging test.
- No chunk reads, rendering calls, player event listeners, resident lists, player locations, spawn locations, outposts, claim outlines, or economy data.
- All registered Towny settlements in the allowed worlds are automatically listed on refresh unless explicitly hidden by staff. Town founding approval remains the responsibility of the existing Towny workflow. No second approval is required. Relocations, renames, capital status and removals are reflected on the next refresh.
- Default publication disabled and world allowlist empty. Default interval 1440 minutes of server ticks (not exact wall-clock time); first refresh 60 seconds after startup, and explicit staff refresh is possible. Marker altitude is a fixed display coordinate, not a real player or town spawn height.
- The nonpersistent Civitates layer is owned solely by this plugin. Its markers are rebuilt on refresh and removed on shutdown where the Dynmap API is available. Staff exclusion removes the current marker immediately where possible. Previously downloaded or cached map data cannot be recalled.

## Browser-only build
Open GitHub Actions > Build RomeCraft Atlas, choose the PR branch or merged main, and run the workflow. A successful run produces the RomeCraftAtlas artifact containing the JAR; no local Maven or command prompt needed. Install via the Minecraft host file manager after staging validation. Do not install Dynmap-Towny or other map integration add-ons alongside Atlas unless their output is explicitly approved.

## Setup on a private test server
1. Back up the server and install compatible official Towny and Dynmap JARs. Keep Dynmap inaccessible to ordinary players while testing.
2. Install RomeCraftAtlas and restart. Confirm publication is disabled and no layer is emitted.
3. In the server file manager edit plugins/RomeCraftAtlas/config.yml. Set allowed-worlds to exact intended world names. Use the default coarse grid or increase it.
4. As authorized staff in game or the hosting browser console, use /rcatlas reload and /rcatlas list. The latter displays registered town UUIDs and coarse positions, including hidden towns; do not run it in public chat or stream the output.
5. Confirm Towny founding permissions enforce the existing staff approval requirement. Set publication-enabled: true and reload, then /rcatlas refresh when ready for a private test. All towns in allowed worlds except explicit exclusions are listed automatically.
6. Use /rcatlas hide <town UUID> for immediate exclusion; use /rcatlas show <town UUID> to remove the exclusion (next refresh), or /rcatlas clear to turn off publication and remove the Atlas layer where possible.
7. Check the actual marker JSON, not just the visible UI: only eligible registered towns, coarse locations, safe labels and capital designation. Verify no live positions, player lists, private markers, or other data from Dynmap or other add-ons reach the public audience. Restrict the Dynmap origin itself, including its direct port and APIs. Disable position/health updates, player markers and web chat separately in Dynmap; this plugin does NOT alter or secure Dynmap's global configuration.
8. For public use, prefer a reviewed static terrain basemap and a minimal filtered public settlement layer. Live or newly rendered terrain may reveal hidden builds even without player markers. Delayed publication alone does not guarantee secrecy. Do not expose the raw Dynmap service until its full data surface and tiles have been reviewed.

## Validation
CI compiles the plugin and tests grid rounding (including negative coordinates), world allowlisting, automatic inclusion, staff exclusion, and changed town locations. On a test server verify moved/renamed towns, deleted towns, permission denial, shutdown/restart, API unavailability, and actual public JSON and tile access. Measure server tick time with representative town counts. No automatic terrain rendering is performed by Atlas. Dynmap still renders independently: configure a single overhead map and rectangular visibility bounds, perform an initial render of already-generated chunks, and disable all render triggers in Dynmap to prevent routine terrain updates. Check any queued renders and use staff-controlled regional updates only when desired. See https://dynmap.wiki.gg/wiki/Configuration.txt and https://dynmap.wiki.gg/wiki/Commands.

## Later work (not implemented)
- Tabularium publication snapshots and authenticated API, linked by Towny town/nation UUID rather than mutable names.
- Public faction colors, separately approved borders and roads, historical maps and staff publication review.
- Website static atlas, and optional Mercurius notices for already published settlement changes.
