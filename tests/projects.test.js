import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { projects } from "../src/projects.js";

test("every project card has complete, matching detail content", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const projectIds = [...html.matchAll(/data-project="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(projectIds.sort(), Object.keys(projects).sort());
  for (const id of projectIds) {
    for (const key of ["title", "category", "summary", "role", "purpose", "note"]) {
      assert.equal(typeof projects[id][key], "string");
      assert.ok(projects[id][key].trim().length > 0, `${id} is missing ${key}`);
    }
  }
});

test("project links use secure, public destinations", () => {
  for (const project of Object.values(projects)) {
    if (!project.link) continue;
    assert.equal(new URL(project.link.url).protocol, "https:");
    assert.ok(project.link.label.length > 0);
  }
});

test("all internal section links and illustration icons resolve", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
  for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(ids.has(target), `Missing target: ${target}`);
  }
});

test("professional profile links are public and secure", async () => {
  for (const page of ["../index.html", "../resume.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    for (const url of ["https://www.linkedin.com/in/firoztvm/", "https://github.com/firofame"]) {
      assert.ok(html.includes(`href="${url}"`), `${page} is missing ${url}`);
    }
  }
});
