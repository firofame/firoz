import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const themeScriptTag = '<script src="/theme.js"></script>';

// Inline the tiny theme bootstrap in production so it no longer costs a render-blocking request.
function inlineThemeScript() {
  return {
    name: "inline-theme-script",
    apply: "build",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        if (!html.includes(themeScriptTag)) throw new Error(`Expected ${themeScriptTag} in page head.`);
        const script = readFileSync(new URL("./public/theme.js", import.meta.url), "utf8").trim();
        return html.replace(themeScriptTag, () => `<script>${script}</script>`);
      },
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [inlineThemeScript()],
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        resume: fileURLToPath(new URL("./resume.html", import.meta.url)),
      },
    },
  },
});
