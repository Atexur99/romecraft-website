# Nexo player directory theme (1.3.1)

Install the previously supplied romecraft_nexo_player_directory_patch.zip by merging its items/, glyphs/ and pack/ folders into plugins/Nexo/. Do not install reference/ or replace the generated pack ZIP. Reload/regenerate the Nexo pack and reconnect with the pack accepted.

The plugin uses the Nexo PlaceholderAPI expansion (%nexo_rc_player_directory%, %nexo_rc_player_profile%, %nexo_shift_-8%) for the registered minecraft:default glyphs, and NexoItems.itemFromId().build() for the eight rc_directory_* items. It does not assume hardcoded Unicode or custom model data. Nexo and PlaceholderAPI are optional runtime dependencies; when unavailable or when the glyph cannot be resolved the inventory is vanilla. Missing individual button items use their vanilla material. Nexo packet/font/pack behavior must be tested on the actual 1.28 server. The generated pack must be current; Paper's hasResourcePack only reports the most recent pack status, not its identity.

Configuration under gui.nexo: enabled, require-loaded-pack (default true), directory-glyph, profile-glyph, horizontal-shift (-8). Existing config files can add these keys manually. If the server sends packs before joining and Paper doesn't report successful load, set require-loaded-pack false only if the pack is known to be loaded. /pd reload reloads config. For vertical alignment, adjust ascent in Nexo glyph YAML and rebuild pack; default ascent 13, height 126.

Slot mapping unchanged. Themed menus omit decorative glass so the background shows; all inventory clicks/drags remain cancelled by holder. Loading menu stays vanilla. Page information is in the directory book tooltip. Identity and profile details remain in item tooltips. Existing permissions, API, sync and database are unchanged.

Staging checklist: verify directory and profile background alignment at different GUI scales; all eight icons; next/previous/filter/sort/search/refresh/back/close; page and player lore; missing pack, missing glyph, missing button and disabled Nexo fallback; inventory shift-click/drag/hotbar swaps; permissions and existing sync. No live tests claimed.
