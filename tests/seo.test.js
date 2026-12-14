import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const siteUrl = "https://firofame.github.io/firoz/";
const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const meta = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];

for (const [page, canonical] of [["../index.html", siteUrl], ["../resume.html", `${siteUrl}resume.html`]]) {
  test(`${page} has canonical, description, and social preview metadata`, async () => {
    const html = await read(page);
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}" />`));
    assert.equal(meta(html, "property", "og:url"), canonical);
    assert.ok(meta(html, "name", "description")?.length > 50);
    for (const key of ["og:title", "og:description", "og:image", "og:image:alt"]) {
      assert.ok(meta(html, "property", key), `${page} is missing ${key}`);
    }
    assert.equal(meta(html, "name", "twitter:card"), "summary_large_image");
    const image = new URL(meta(html, "property", "og:image"));
    assert.ok(image.href.startsWith(siteUrl));
    await access(new URL(`../public/${image.pathname.split("/").pop()}`, import.meta.url));
  });
}

test("structured data is valid JSON and matches the visible profile", async () => {
  const html = await read("../index.html");
  const [, json] = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const person = JSON.parse(json);
  assert.equal(person["@type"], "Person");
  assert.equal(person.name, "Firoz Ahmed");
  assert.equal(person.url, siteUrl);
  for (const url of person.sameAs) assert.ok(html.includes(`href="${url}"`), `sameAs ${url} is not linked on the page`);
  for (const skill of ["React Native", "GraphQL", "Firebase"]) assert.ok(person.knowsAbout.includes(skill));
});

test("sitemap lists every published page and robots.txt points to it", async () => {
  const sitemap = await read("../public/sitemap.xml");
  assert.ok(sitemap.includes(`<loc>${siteUrl}</loc>`));
  assert.ok(sitemap.includes(`<loc>${siteUrl}resume.html</loc>`));
  assert.ok((await read("../public/robots.txt")).includes(`Sitemap: ${siteUrl}sitemap.xml`));
});

test("buttons declare an explicit type", async () => {
  for (const page of ["../index.html", "../resume.html"]) {
    const html = await read(page);
    for (const [button] of html.matchAll(/<button\b[^>]*>/g)) {
      assert.match(button, /\btype="button"/, `${page}: ${button}`);
    }
  }
});

test("each page loads one bundled stylesheet, and the portfolio skips résumé-only styles", async () => {
  assert.ok(!(await read("../src/styles.css")).includes("resume.css"));
  assert.ok((await read("../src/resume.css")).startsWith('@import url("./styles.css");'));
  for (const [page, sheet] of [["../index.html", "styles"], ["../resume.html", "resume"]]) {
    const sheets = [...(await read(page)).matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(sheets, [`./src/${sheet}.css`]);
  }
});
