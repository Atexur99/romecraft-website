# RomeCraft II visibility rollout

## Search Console and measurement

1. After review and production deployment, verify the domain property romecraft2.com at https://search.google.com/search-console/ using the DNS TXT record supplied by Google. Add the record in Cloudflare; do not remove unrelated DNS records.
2. Submit https://romecraft2.com/sitemap-index.xml and https://romecraft2.com/image-sitemap.xml. Inspect homepage, /join/, /media/, /factions/, /professions/ and /history/. Request indexing only for published canonical URLs.
3. Record a baseline of impressions, clicks, CTR, average position, indexed pages, and Google Images performance. Compare trailing 28-day windows; rankings are not guaranteed. Target natural language such as ancient Rome Minecraft roleplay, Roman Minecraft server, historical Minecraft roleplay, ancient Mediterranean Minecraft, and Roman Minecraft resource pack where actually relevant.
4. If desired, enable Cloudflare Web Analytics from the Cloudflare dashboard and verify it collects page views after deployment. The site does not install a third-party tracker or invent a measurement ID. For recruitment, create distinct Discord invite links in the server for Website, PMC server, and PMC resource pack (no expiry if appropriate); keep the existing known invite until replacement links are verified. The data-discord-placement attributes identify CTA locations for a future consent-appropriate outbound event integration; they do not transmit events themselves.
5. Track weekly: PMC listing views, resource-pack downloads, website traffic by source, Discord invite uses, whitelist applications. Invite uses are not equivalent to successful onboarding or unique players. No live analytics baseline has been obtained.

## Planet Minecraft update (manual account-owner action)

Current public server listing: https://www.planetminecraft.com/server/romecraft-2-mithridatvm/
Current resource-pack listing: https://www.planetminecraft.com/texture-pack/romecraft-ii-mithridatum/
The public server listing has legacy connection and gameplay language; reconcile it with the current staff-approved access status before publishing. Do not promise public access or weekly events unless verified. Public resource pack and server-only assets must remain distinct. Preserve existing credits and download links.

### Server listing title
RomeCraft II: Mithridatvm | Ancient Roman Minecraft Roleplay

### Server listing description (paste-ready)
Salvete, amici!

RomeCraft II is a historical Minecraft Java roleplay project inspired by the ancient Mediterranean. Set in the world of Mithridatvm, our community is building a place where players can inhabit a civilization rather than merely explore a map.

Choose your character's place among Rome's civilian SPQR and Legion, the kingdom of Pontus, the Hellenic poleis, or Celtic and other native Anatolian communities. Explore monumental temples, bustling settlements, rural landscapes and the traditions of daily life. Our development focuses on interconnected professions, character-driven roleplay, custom equipment and historically inspired architecture.

Discover the project: https://romecraft2.com/?utm_source=planetminecraft&utm_medium=referral&utm_campaign=server_listing
Explore screenshots: https://romecraft2.com/media/?utm_source=planetminecraft&utm_medium=referral&utm_campaign=server_listing
How to join: https://romecraft2.com/join/?utm_source=planetminecraft&utm_medium=referral&utm_campaign=server_listing
Join the official Discord: https://discord.gg/RnhzejDqzY

RomeCraft II is in development. Follow our Discord for current access, whitelist and launch announcements. Features and availability may change as development continues. Java Edition; consult official access guidance for the currently supported version.

### Server listing photo order (upload these local WebP files; convert to PNG/JPEG if PMC rejects WebP)
1. public/assets/screenshots/homepage/golden-hour-city-panorama-04-113.webp
2. public/assets/screenshots/homepage/coastal-city-sunset-03-155.webp
3. public/assets/screenshots/events/shield-formation-at-sunset-01-126.webp
4. public/assets/screenshots/homepage/agricultural-valley-golden-hour-08-073.webp
5. public/assets/screenshots/professions/farmers-in-crop-rows-08-034.webp
6. public/assets/screenshots/world/classical-bath-interior-03-115.webp
7. public/assets/screenshots/world/theater-and-mountain-landscape-03-053.webp
8. public/assets/screenshots/events/gathering-in-flowering-atrium-02-142.webp
9. public/assets/screenshots/homepage/waterfront-mountain-reflection-04-078.webp
10. public/assets/screenshots/factions/roman-standard-bearer-05-124.webp

### Resource-pack listing (add this near the top; retain technical instructions, download and credits)
Explore the world behind the textures. RomeCraft II: Mithridatvm is part of a historical Minecraft roleplay project inspired by ancient Rome and the Mediterranean. Follow the project, discover screenshots, and join the community: https://romecraft2.com/join/?utm_source=planetminecraft&utm_medium=referral&utm_campaign=resource_pack . Join our Discord: https://discord.gg/RnhzejDqzY . Some artwork and models featured in server screenshots are server-exclusive; check the public pack's release notes for compatibility and included content.

### Suggested resource-pack images
- public/assets/screenshots/world/patterned-sanctuary-interior-05-019.webp
- public/assets/screenshots/world/mosaic-and-colonnades-01-065.webp
- public/assets/screenshots/world/richly-colored-temple-facade-06-031.webp
- public/assets/screenshots/world/painted-pool-room-08-069.webp
- public/assets/screenshots/development/decorative-metal-and-terracotta-blocks-06-004.webp
Confirm which assets are public-pack content; label server-only demonstrations. Use a substantive update log when publishing genuine new content, not artificial bumps.

## Release checklist
- Run the existing website GitHub Actions build and Cloudflare preview. Check mobile and desktop banner readability and that all image paths return 200.
- Check page titles/canonical metadata, sitemap URLs, image alt text, and actual Discord invite destination. Confirm page and image sitemap URLs use the production canonical path.
- Review faction illustrations for cultural accuracy; they are thematic scenes, not verified faction locations.
- Check all public screenshots for usernames, chat, private data, or sensitive information before promoting them externally.
- Review and publish PMC edits via the account owner; no direct PMC edit access was available.
