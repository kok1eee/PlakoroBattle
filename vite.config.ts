import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      input: { index: "index.html", "data-editor": "data-editor.html" },
    },
  },
});
