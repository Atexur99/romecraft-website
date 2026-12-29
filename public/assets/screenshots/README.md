# RomeCraft II website screenshot library

Upload new screenshots into the category directories below. These are static Astro assets and are served at `/assets/screenshots/<category>/<filename>` after deployment. This is an editorial upload library: uploading a file alone does not add it to any page; a later page edit selects and captions the images.

- [homepage](homepage/): Wide cinematic landscapes, impressive cities and candidate hero banners. Include at least one landscape-oriented shot.
- [world](world/): Cities, landscapes, architecture, interiors, monuments, ports and roads.
- [factions](factions/): Screenshots representing SPQR, Legion, Pontus, Hellenes and Celtic or other native communities of Anatolia. Prefix filenames with faction name.
- [professions](professions/): In-game workstations, crafting, resource gathering and profession gameplay. Keep item sprites in the existing public/assets/professions directory.
- [events](events/): Roleplay, battles, festivals, gatherings, and community events.
- [development](development/): Work-in-progress builds, new gameplay systems, custom models shown in-game, and development milestones. Label unfinished content accurately.
- [gallery](gallery/): General promotional screenshots or miscellaneous scenes that do not fit the other categories.

## Existing assets

- Historical screenshots from earlier RomeCraft worlds: [`src/assets/history`](../../../src/assets/history/). Preserve original files and record dates and attribution if known. History page placement is curated.
- Profession item icons: [`public/assets/professions`](../professions/). Keep the original transparent pixel-art assets there.

## Upload guidance

- Prefer descriptive lowercase kebab-case filenames, e.g. `lycia-forum-sunset.webp` or `pontus-temple-01.png`. Include only verified world or faction names.
- WebP or JPEG is preferred for full-size website screenshots; PNG originals are welcome, especially for pixel art. For hero images aim for 1920×1080 or larger, without stretching. For other landscape photos, 1280–1920 pixels wide is generally sufficient.
- Aim for under 1 MB per optimized screenshot where practical; retain higher quality originals if needed. Avoid uploading archives, game saves, private information, or unlicensed third-party art.
- If known, provide date, location, credit, project stage and intended placement in a short note alongside the upload. Do not describe archival or development images as live gameplay.
- Upload through GitHub's Add file → Upload files; commit to the photo-library branch if the draft PR is still open, otherwise use a new branch or the main branch as appropriate. The repository is public.
