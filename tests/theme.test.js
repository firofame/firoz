import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const script = await readFile(new URL("../public/theme.js", import.meta.url), "utf8");
const storageKey = "theme-preference";

function eventTarget(properties = {}) {
  const listeners = new Map();
  return {
    ...properties,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(listener);
    },
    dispatch(type, event = {}) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
}

function createPage({ dark = false, storage = new Map(), blockedRead = false, blockedWrite = false } = {}) {
  const warnings = [];
  const root = { dataset: {} };
  const meta = { content: "#f8f7f2" };
  const selector = eventTarget({ value: "system" });
  const systemTheme = eventTarget({ matches: dark });
  const document = eventTarget({
    documentElement: root,
    querySelector(query) {
      if (query === 'meta[name="theme-color"]') return meta;
      if (query === ".theme-select") return selector;
      throw new Error(`Unexpected selector: ${query}`);
    },
  });
  const window = eventTarget({
    matchMedia(query) {
      assert.equal(query, "(prefers-color-scheme: dark)");
      return systemTheme;
    },
    localStorage: {
      getItem(key) {
        if (blockedRead) throw new Error("Storage reads are blocked.");
        return storage.get(key) ?? null;
      },
      setItem(key, value) {
        if (blockedWrite) throw new Error("Storage writes are blocked.");
        storage.set(key, value);
      },
      removeItem(key) {
        if (blockedWrite) throw new Error("Storage writes are blocked.");
        storage.delete(key);
      },
    },
  });

  runInNewContext(script, { window, document, console: { warn: (...args) => warnings.push(args) } });
  return {
    root, meta, selector, storage, warnings, window,
    ready: () => document.dispatch("DOMContentLoaded"),
    select(value) {
      selector.value = value;
      selector.dispatch("change");
    },
    changeSystem(matches) {
      systemTheme.matches = matches;
      systemTheme.dispatch("change");
    },
  };
}

test("the initial theme follows the system before DOM content loads", () => {
  for (const dark of [false, true]) {
    const page = createPage({ dark });
    assert.equal(page.root.dataset.theme, dark ? "dark" : "light");
    assert.equal(page.meta.content, dark ? "#181d18" : "#f8f7f2");
    page.ready();
    assert.equal(page.selector.value, "system");
    assert.equal(page.storage.size, 0);
  }
});

test("system mode follows live operating-system changes", () => {
  const page = createPage();
  page.ready();
  page.changeSystem(true);
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.meta.content, "#181d18");
  page.changeSystem(false);
  assert.equal(page.root.dataset.theme, "light");
  assert.equal(page.selector.value, "system");
});

test("manual overrides persist across pages and ignore system changes", () => {
  for (const theme of ["light", "dark"]) {
    const page = createPage({ dark: theme === "light" });
    page.ready();
    page.select(theme);
    assert.equal(page.root.dataset.theme, theme);
    assert.equal(page.storage.get(storageKey), theme);
    page.changeSystem(theme === "light");
    assert.equal(page.root.dataset.theme, theme);

    const nextPage = createPage({ dark: theme === "light", storage: page.storage });
    assert.equal(nextPage.root.dataset.theme, theme);
    nextPage.ready();
    assert.equal(nextPage.selector.value, theme);
  }
});

test("selecting system clears the override and resumes live updates", () => {
  const page = createPage({ dark: true, storage: new Map([[storageKey, "light"]]) });
  page.ready();
  page.select("system");
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.storage.has(storageKey), false);
  page.changeSystem(false);
  assert.equal(page.root.dataset.theme, "light");
});

test("theme changes and storage clearing synchronize across tabs", () => {
  const page = createPage({ dark: true });
  page.ready();
  page.window.dispatch("storage", { key: storageKey, newValue: "light" });
  assert.equal(page.root.dataset.theme, "light");
  assert.equal(page.selector.value, "light");
  page.window.dispatch("storage", { key: "unrelated", newValue: "dark" });
  assert.equal(page.root.dataset.theme, "light");
  page.window.dispatch("storage", { key: storageKey, newValue: null });
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.selector.value, "system");
  page.window.dispatch("storage", { key: storageKey, newValue: "light" });
  page.window.dispatch("storage", { key: null, newValue: null });
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.selector.value, "system");
});

test("system changes and cross-tab overrides before DOM readiness initialize the selector correctly", () => {
  const page = createPage();
  page.changeSystem(true);
  assert.equal(page.root.dataset.theme, "dark");
  page.window.dispatch("storage", { key: storageKey, newValue: "light" });
  page.ready();
  assert.equal(page.selector.value, "light");
  assert.equal(page.root.dataset.theme, "light");
});

test("invalid stored preferences are reported and use the system theme", () => {
  const page = createPage({ dark: true, storage: new Map([[storageKey, "invalid"]]) });
  page.ready();
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.selector.value, "system");
  assert.equal(page.warnings.length, 1);
  page.window.dispatch("storage", { key: storageKey, newValue: "invalid" });
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.warnings.length, 2);
});

test("blocked storage is reported without preventing current-page theme changes", () => {
  const page = createPage({ dark: true, blockedRead: true, blockedWrite: true });
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.warnings.length, 1);
  page.ready();
  page.select("light");
  assert.equal(page.root.dataset.theme, "light");
  assert.equal(page.warnings.length, 2);
  page.select("system");
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.warnings.length, 3);
  page.changeSystem(false);
  assert.equal(page.root.dataset.theme, "light");
});

test("both pages load the shared theme script before styles and expose labeled theme choices", async () => {
  for (const file of ["index.html", "resume.html"]) {
    const html = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    const scriptPosition = html.indexOf('<script src="/theme.js"></script>');
    assert.ok(scriptPosition > -1, `${file} is missing theme initialization`);
    assert.ok(scriptPosition < html.indexOf('rel="stylesheet"'), `${file} initializes themes too late`);
    assert.match(html, /<label[^>]+for="theme-preference">Color theme<\/label>/);
    assert.match(html, /<select class="theme-select" id="theme-preference">/);
    for (const theme of ["system", "light", "dark"]) {
      assert.match(html, new RegExp(`<option value="${theme}">`));
    }
  }
});
