import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const pages = ["../index.html", "../resume.html"];

test("pages have unique ids and every aria reference resolves", async () => {
  for (const page of pages) {
    const html = await read(page);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, `${page} has duplicate ids`);
    const idSet = new Set(ids);
    for (const [, refs] of html.matchAll(/aria-(?:labelledby|controls|describedby)="([^"]+)"/g)) {
      for (const ref of refs.split(/\s+/)) assert.ok(idSet.has(ref), `${page} references missing id ${ref}`);
    }
    assert.match(html, /<html lang="en">/);
    assert.ok(html.match(/<title>([^<]+)<\/title>/)?.[1].trim().length > 0, `${page} needs a title`);
  }
});

test("every new-tab link carries noopener, and relative links resolve to real files", async () => {
  for (const page of pages) {
    const html = await read(page);
    for (const [anchor] of html.matchAll(/<a\b[^>]*>/g)) {
      if (anchor.includes('target="_blank"')) assert.match(anchor, /\brel="[^"]*\bnoopener\b/, `${page}: ${anchor}`);
    }
    for (const [, href] of html.matchAll(/href="(\.\/[^"#]+)(?:#[^"]*)?"/g)) {
      const path = href.slice(2);
      const candidates = [`../${path}`, `../public/${path}`];
      let found = false;
      for (const candidate of candidates) {
        try {
          await access(new URL(candidate, import.meta.url));
          found = true;
          break;
        } catch {
          // try the public/ copy next
        }
      }
      assert.ok(found, `${page} links to missing file ${href}`);
    }
  }
});

test("each page loads only its own module, and the elements its script queries exist", async () => {
  const [index, resume] = await Promise.all([read("../index.html"), read("../resume.html")]);
  assert.ok(index.includes('<script type="module" src="./src/main.js"></script>'));
  assert.ok(!index.includes("./src/resume.js"));
  assert.ok(resume.includes('<script type="module" src="./src/resume.js"></script>'));
  assert.ok(!resume.includes("./src/main.js"));

  const hooksOf = async (scriptPath, html) => {
    const script = await read(scriptPath);
    for (const [, selector] of script.matchAll(/querySelector(?:All)?\("([^"]+)"\)/g)) {
      if (selector.startsWith("#")) {
        assert.ok(html.includes(`id="${selector.slice(1)}"`), `${scriptPath} needs ${selector}`);
      } else if (selector.startsWith(".")) {
        const classes = [...html.matchAll(/class="([^"]+)"/g)].flatMap((match) => match[1].split(/\s+/));
        assert.ok(classes.includes(selector.slice(1)), `${scriptPath} needs .${selector.slice(1)}`);
      } else if (selector === "[data-project]") {
        assert.ok(html.includes("data-project="), `${scriptPath} needs [data-project] buttons`);
      }
      // "main section[id]" is structural; its ids are covered by the link-resolution tests.
    }
  };
  await hooksOf("../src/main.js", index);
  await hooksOf("../src/resume.js", resume);
});

test("theme.js's assumptions hold on both pages, and og:image dimensions match the file", async () => {
  const png = await readFile(new URL("../public/og-image.png", import.meta.url));
  assert.equal(png.subarray(1, 4).toString("ascii"), "PNG");
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);

  for (const page of pages) {
    const html = await read(page);
    // theme.js dereferences this meta unconditionally on every page it runs on.
    assert.equal([...html.matchAll(/<meta name="theme-color" content="[^"]+" \/>/g)].length, 1, `${page} theme-color meta`);
    const meta = (name) => html.match(new RegExp(`<meta property="og:${name}" content="([^"]*)"`))?.[1];
    assert.equal(Number(meta("image:width")), width, `${page} og:image:width`);
    assert.equal(Number(meta("image:height")), height, `${page} og:image:height`);
  }
});
