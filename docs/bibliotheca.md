# Bibliotheca preview

Source: Atexur99/romecraft-knowledge PR #11, Bibliotheca/CITY_INDEX.md. The JSON is a manually curated snapshot of 43 candidate names and regions, not approved historical articles. The preview deliberately labels all entries as preliminary and uses no private repository credentials. Individual research pages are noindex.

Before public launch, approve the city roster and historical articles, replace research placeholders, and establish a reviewed export containing only explicitly public approved entries. A future private-repository build integration should use narrowly scoped access and an allowlisted export; never copy the whole knowledge repository or expose credentials in browser code. No automatic sync is implemented. No live Towny, Mercurius or character account integration is required.

Preview checks: npm run build; verify /bibliotheca/, all 43 city routes, region and text filters, no-results state, mobile Explore menu and links. Cloudflare preview deployment is separate from production; confirm the preview domain is assigned to this branch before testing.
