# RomeCraft II development map — browser-only setup

Public address: https://map.romecraft2.com/ (not active until configured). Dynmap runs on the Minecraft host, Cloudflare serves HTTPS at the edge; it does not render or store the world. The Minecraft host is HeavyNode. Confirm the actual web-port allocation, world name and bounds before applying these examples.

## Preferred: Cloudflare Tunnel
Ask HeavyNode whether they offer a cloudflared connector on the game container network or a managed private HTTPS reverse proxy. A Tunnel needs an always-on connector on the hosting side; installing it on your own PC is neither required nor useful. If the connector is colocated, set Dynmap bind address to 127.0.0.1 and the allocated port. If separate, use the private interface/address reachable by the connector; bind 0.0.0.0 only if required and firewall direct access. In Cloudflare dashboard > Networking > Tunnels, create/select the host connector, add published application hostname map.romecraft2.com, HTTP service URL pointing to the reachable private Dynmap address and port, no path restriction. No Access login policy during the public development period. The tunnel creates the DNS route. The example ingress is for locally managed connectors; no credentials are included.

If HeavyNode provides a managed reverse proxy instead, configure the custom hostname there and use the DNS record supplied by the host, with Cloudflare Full (strict) once the origin TLS certificate is valid. Do not change zone-wide SSL settings to Flexible or expose the game server port as a map.

## Fallback: separate Cloudflare Worker
Only if the host cannot provide a private tunnel or managed proxy and the assigned Dynmap HTTP port is publicly reachable. This route does not prevent direct port access or encrypt an HTTP-only origin hop; use HTTPS origin when supported and ask the host to restrict direct access. Do not use this as a privacy boundary.
1. HeavyNode Network: allocate a separate TCP port and set it in the Dynmap config; never reuse the Minecraft game port.
2. Cloudflare DNS: make a DNS-only origin hostname (e.g. dynmap-origin.romecraft2.com) pointing to the allocated origin IP, or use the provider's existing non-proxied hostname. The origin hostname will be publicly resolvable.
3. In Cloudflare Workers & Pages, create romecraft-dynmap from the separate dynmap-proxy directory (deploy command npx wrangler deploy in the cloud build, not on your PC). Set DYNMAP_ORIGIN to the exact http://hostname:allocated-port or HTTPS equivalent as a runtime secret/variable in the dashboard. No Minecraft or website tokens are required. Do not deploy if map.romecraft2.com is already used by a Tunnel or managed proxy.
4. Deploy and test. Worker custom domain creates the public DNS/TLS binding. Fixed origin, GET/HEAD only, no cookies forwarded, no caching by default. Test all Dynmap assets and polling; the Worker is a fallback and may need path compatibility adjustments. Worker request limits apply; prefer a Tunnel for frequent map polling.
5. In either mode set a Cloudflare cache bypass rule scoped to map.romecraft2.com while testing (especially /up/* and marker JSON). Do not cache staff position data. No zone-wide changes.

## Server config and first render
Back up the actual Dynmap configuration.txt and worlds.txt. Apply the override reference in place; never replace the entire config with the snippet. Keep InternalClientUpdateComponent and MarkersComponent. Select one overhead map at low resolution. Use exact actual world bounds, not the example centered coordinates, and disable all private worlds. Use a separate map port from the game port. Restart Paper using HeavyNode's browser panel. Confirm the Dynmap startup log says the web server is listening. Keep ordinary players off the server while development tracking is enabled. In hiddenplayers.txt list only consenting staff names; display-whitelist true means only those players should appear. Confirm in actual public world update JSON that non-whitelisted players are not exposed. Public data can be copied permanently, so staff must understand visibility. Web chat is disabled.

From the host's browser server console, use dynmap fullrender <world>:flat once after verifying actual world name, bounds, generated chunks and map name; test a small region first if desired. No routine terrain triggers. New Towny markers do not require another terrain render. Staff may later choose regional renders for public builds. Pause/cancel if TPS degrades. Confirm rendering and disk usage. Do not expose cave maps or private terrain. Atlas is independently developed in PR #25.

## Before reopening gameplay
Set sendposition false in InternalClientUpdateComponent AND all world overrides; set sendhealth false, remove playermarkers component, empty the staff whitelist with display-whitelist true, verify no player location/health in actual responses, purge Cloudflare map cache if any, and remove old cached tiles/markers revealing private builds. If this cannot be validated, disable public routing until corrected.

References:
- https://github.com/webbukkit/dynmap/blob/v3.8/spigot/src/main/resources/configuration.txt
- https://github.com/webbukkit/dynmap/blob/v3.8/DynmapCore/src/main/resources/worlds.txt
- https://developers.cloudflare.com/tunnel/get-started/
- https://developers.cloudflare.com/workers/configuration/compatibility-flags/#allow-specifying-a-custom-port-when-making-a-subrequest-with-the-fetch-api
- https://dynmap.wiki.gg/wiki/Use_dynmap_via_Pterodactyl

Prepared templates only: no live Cloudflare, DNS, HeavyNode or Dynmap settings have been changed. The actual port, origin, connector availability, world names and bounds are still unknown. Do not merge/deploy the fallback Worker without selecting the routing approach.
