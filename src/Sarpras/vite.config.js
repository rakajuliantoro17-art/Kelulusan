import { defineConfig } from "vite";
import { resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { readdirSync, statSync } from "node:fs";
const root = fileURLToPath(new URL(".", import.meta.url));
const pageRoot = resolve(root, "legacy/pages");
function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const file = resolve(dir, name);
    return statSync(file).isDirectory() ? htmlFiles(file) : file.endsWith(".html") ? [file] : [];
  });
}
const corePages = ["login", "admin", "executive", "user"].flatMap((group) => htmlFiles(resolve(pageRoot, group)));
const entries = [resolve(root, "index.html"), ...corePages];
const input = Object.fromEntries(entries.map((file) => [
  file === resolve(root, "index.html") ? "index" : relative(pageRoot, file).replace(/\\/g, "/").replace(/\.html$/, "").replace(/\/index$/, ""),
  file
]));
export default defineConfig({
  base: "/sarprasin/",
  plugins: [{
    name: "sarprasin-html-paths",
    enforce: "pre",
    transformIndexHtml: {
      order: "pre",
      handler(html) { return html.replaceAll("/src/assets/", "/assets/"); }
    }
  }],
  build: { outDir: resolve(root, "../../dist/sarprasin"), emptyOutDir: true, rollupOptions: { input } }
});
