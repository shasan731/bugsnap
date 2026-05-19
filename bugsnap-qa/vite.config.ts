import react from "@vitejs/plugin-react";
import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const projectRoot = __dirname;
const popupRoot = resolve(projectRoot, "src/popup");
const outDir = resolve(projectRoot, "dist");

function copyManifestPlugin(): Plugin {
  return {
    name: "copy-extension-manifest",
    closeBundle() {
      mkdirSync(outDir, { recursive: true });
      copyFileSync(resolve(projectRoot, "manifest.json"), resolve(outDir, "manifest.json"));
    }
  };
}

export default defineConfig({
  root: popupRoot,
  base: "./",
  publicDir: resolve(projectRoot, "public"),
  plugins: [react(), copyManifestPlugin()],
  build: {
    outDir,
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(popupRoot, "popup.html"),
        editor: resolve(popupRoot, "editor.html"),
        "service-worker": resolve(projectRoot, "src/background/service-worker.ts")
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "service-worker" ? "service-worker.js" : "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]"
      }
    }
  }
});
