import { defineConfig } from "vite";

import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  base: "./",

  build: {
    rollupOptions: {
      input: { index: "index.html", "data-editor": "data-editor.html" },
    },
  },

  plugins: [cloudflare()]
});
