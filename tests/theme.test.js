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
  const controls = ["system", "light", "dark"].map((theme) => eventTarget({
    dataset: { themePreference: theme },
    attributes: { "aria-pressed": String(theme === "system") },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  }));
  const systemTheme = eventTarget({ matches: dark });
  const document = eventTarget({
    documentElement: root,
    querySelector(query) {
      if (query === 'meta[name="theme-color"]') return meta;
      throw new Error(`Unexpected selector: ${query}`);
    },
    querySelectorAll(query) {
      assert.equal(query, "[data-theme-preference]");
      return controls;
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
    root, meta, controls, storage, warnings, window,
    ready: () => document.dispatch("DOMContentLoaded"),
    choose(value) {
      const button = controls.find((control) => control.dataset.themePreference === value);
      assert.ok(button, `Missing theme button: ${value}`);
      button.dispatch("click");
    },
    get selectedPreference() {
      const pressed = controls.filter((button) => button.attributes["aria-pressed"] === "true");
      assert.equal(pressed.length, 1, "Exactly one theme button should be pressed");
      return pressed[0].dataset.themePreference;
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
    assert.equal(page.selectedPreference, "system");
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
  assert.equal(page.selectedPreference, "system");
});

test("manual overrides persist across pages and ignore system changes", () => {
  for (const theme of ["light", "dark"]) {
    const page = createPage({ dark: theme === "light" });
    page.ready();
    page.choose(theme);
    assert.equal(page.root.dataset.theme, theme);
    assert.equal(page.selectedPreference, theme);
    assert.equal(page.storage.get(storageKey), theme);
    page.changeSystem(theme === "light");
    assert.equal(page.root.dataset.theme, theme);

    const nextPage = createPage({ dark: theme === "light", storage: page.storage });
    assert.equal(nextPage.root.dataset.theme, theme);
    nextPage.ready();
    assert.equal(nextPage.selectedPreference, theme);
  }
});

test("selecting system clears the override and resumes live updates", () => {
  const page = createPage({ dark: true, storage: new Map([[storageKey, "light"]]) });
  page.ready();
  page.choose("system");
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.selectedPreference, "system");
  assert.equal(page.storage.has(storageKey), false);
  page.changeSystem(false);
  assert.equal(page.root.dataset.theme, "light");
});

test("theme changes and storage clearing synchronize across tabs", () => {
  const page = createPage({ dark: true });
  page.ready();
  page.window.dispatch("storage", { key: storageKey, newValue: "light" });
  assert.equal(page.root.dataset.theme, "light");
  assert.equal(page.selectedPreference, "light");
  page.window.dispatch("storage", { key: "unrelated", newValue: "dark" });
  assert.equal(page.root.dataset.theme, "light");
  page.window.dispatch("storage", { key: storageKey, newValue: null });
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.selectedPreference, "system");
  page.window.dispatch("storage", { key: storageKey, newValue: "light" });
  page.window.dispatch("storage", { key: null, newValue: null });
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.selectedPreference, "system");
});

test("system changes and cross-tab overrides before DOM readiness initialize the pressed button correctly", () => {
  const page = createPage();
  page.changeSystem(true);
  assert.equal(page.root.dataset.theme, "dark");
  page.window.dispatch("storage", { key: storageKey, newValue: "light" });
  page.ready();
  assert.equal(page.selectedPreference, "light");
  assert.equal(page.root.dataset.theme, "light");
});

test("invalid stored preferences are reported and use the system theme", () => {
  const page = createPage({ dark: true, storage: new Map([[storageKey, "invalid"]]) });
  page.ready();
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.selectedPreference, "system");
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
  page.choose("light");
  assert.equal(page.root.dataset.theme, "light");
  assert.equal(page.selectedPreference, "light");
  assert.equal(page.warnings.length, 2);
  page.choose("system");
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.selectedPreference, "system");
  assert.equal(page.warnings.length, 3);
  page.changeSystem(false);
  assert.equal(page.root.dataset.theme, "light");
});

test("clicking the selected icon keeps that preference active", () => {
  const page = createPage();
  page.ready();
  page.choose("dark");
  page.choose("dark");
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.selectedPreference, "dark");
  assert.equal(page.storage.get(storageKey), "dark");
});

test("both pages load the shared theme script before styles and expose accessible icon buttons", async () => {
  for (const file of ["index.html", "resume.html"]) {
    const html = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    const scriptPosition = html.indexOf('<script src="/theme.js"></script>');
    assert.ok(scriptPosition > -1, `${file} is missing theme initialization`);
    assert.ok(scriptPosition < html.indexOf('rel="stylesheet"'), `${file} initializes themes too late`);
    assert.match(html, /<div class="theme-controls" role="group" aria-label="Color theme">/);
    assert.doesNotMatch(html, /<select\b/);
    const buttons = [...html.matchAll(/<button\b[^>]*data-theme-preference="([^"]+)"[^>]*>[\s\S]*?<\/button>/g)];
    assert.equal(buttons.length, 3);
    for (const theme of ["system", "light", "dark"]) {
      const button = buttons.find((match) => match[1] === theme)?.[0];
      assert.ok(button, `${file} is missing the ${theme} button`);
      const label = `${theme[0].toUpperCase()}${theme.slice(1)} theme`;
      assert.match(button, new RegExp(`aria-label="${label}"`));
      assert.match(button, /type="button"/);
      assert.match(button, new RegExp(`aria-pressed="${theme === "system"}"`));
      assert.match(button, new RegExp(`title="Use ${theme} theme"`));
      assert.match(button, /<svg[^>]+aria-hidden="true"[^>]+focusable="false"/);
    }
  }
});
