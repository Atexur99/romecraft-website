// RomeCraft is a static public website. The player-data API is a separate Worker.
import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://romecraft2.com",
  output: "static",
  integrations: [mdx(), sitemap({ filter: (page) => !/^\/(account|settings)(\/|$)/.test(new URL(page).pathname) })],
});
