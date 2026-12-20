import { defineConfig } from "vite";

export default defineConfig({
  root: "site",
  base: "./",
  publicDir: false,
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
});
