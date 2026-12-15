import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { projects } from "../src/projects.js";

// main.js is a browser module touching the whole page; run it against a small fake
// DOM (like theme.test.js) with the projects import injected, so its menu, dialog,
// scroll-spy and copy-email behaviour get regression coverage too.
const source = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
const script = source.replace(/^import \{ projects \} from "\.\/projects\.js";\n/, "");
if (script === source) throw new Error("main.test.js: could not strip the projects import from main.js");

class FakeClassList {
  constructor() {
    this.values = new Set();
  }
  add(value) {
    this.values.add(value);
  }
  remove(value) {
    this.values.delete(value);
  }
  toggle(value, force) {
    const next = force === undefined ? !this.values.has(value) : Boolean(force);
    if (next) this.values.add(value);
    else this.values.delete(value);
    return next;
  }
  contains(value) {
    return this.values.has(value);
  }
}

class FakeElement {
  constructor(name) {
    this.name = name;
    this.tagName = name.toUpperCase();
    this.parentNode = null;
    this.dataset = {};
    this.attributes = new Map();
    this.textContent = "";
    this.children = [];
    this.listeners = new Map();
    this.classList = new FakeClassList();
    this.focusCount = 0;
    this.queryMap = new Map();
    this.queryAllMap = new Map();
  }
  get hash() {
    return this.attributes.get("href") ?? "";
  }
  setAttribute(key, value) {
    this.attributes.set(key, String(value));
  }
  getAttribute(key) {
    return this.attributes.get(key) ?? null;
  }
  removeAttribute(key) {
    this.attributes.delete(key);
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parentNode = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  emitLocal(type, event) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
  async dispatch(type, props = {}) {
    const event = {
      type,
      target: this,
      defaultPrevented: false,
      stopped: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.stopped = true;
      },
      ...props,
    };
    const pending = [];
    for (let node = this; node && !event.stopped; node = node.parentNode) {
      for (const listener of node.listeners.get(type) ?? []) {
        const result = listener(event);
        if (result?.then) pending.push(result);
      }
    }
    await Promise.all(pending);
    return event;
  }
  contains(other) {
    for (let node = other; node; node = node.parentNode) if (node === this) return true;
    return false;
  }
  closest(selector) {
    for (let node = this; node; node = node.parentNode) {
      if (node.tagName === selector.toUpperCase()) return node;
    }
    return null;
  }
  focus() {
    this.focusCount += 1;
    this.onFocus?.(this);
  }
  querySelector(selector) {
    if (!this.queryMap.has(selector)) throw new Error(`Unexpected selector on ${this.name}: ${selector}`);
    return this.queryMap.get(selector);
  }
  querySelectorAll(selector) {
    if (!this.queryAllMap.has(selector)) throw new Error(`Unexpected selector on ${this.name}: ${selector}`);
    return this.queryAllMap.get(selector);
  }
}

function createPage({ clipboard = "ok" } = {}) {
  const warnings = [];
  const errors = [];
  const copied = [];
  const harness = { focused: null };

  const make = (name, parent) => {
    const element = new FakeElement(name);
    element.onFocus = (self) => {
      harness.focused = self;
    };
    if (parent) element.parentNode = parent;
    return element;
  };

  const document = make("#document");
  const body = make("body", document);
  document.body = body;

  const header = make("header", body);
  const menuToggle = make("button", header);
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Open navigation");
  const navigation = make("nav", header);
  navigation.setAttribute("id", "navigation");
  const navLinks = {};
  for (const [key, href] of [["about", "#about"], ["work", "#work"], ["contact", "#contact"]]) {
    const link = make("a", navigation);
    link.setAttribute("href", href);
    navLinks[key] = link;
  }
  navigation.queryAllMap.set('a[href^="#"]', Object.values(navLinks));

  const main = make("main", body);
  const sections = ["home", "work", "about"].map((id) => {
    const section = make("section", main);
    section.id = id;
    section.setAttribute("id", id);
    return section;
  });
  const outside = make("div", main);

  const dialog = make("dialog", body);
  dialog.setAttribute("id", "project-dialog");
  dialog.open = false;
  dialog.showModal = () => {
    if (dialog.open) throw new Error("showModal called on an open dialog");
    dialog.open = true;
  };
  dialog.close = () => {
    if (!dialog.open) return;
    dialog.open = false;
    dialog.emitLocal("close", { type: "close", target: dialog });
  };
  dialog.getBoundingClientRect = () => ({ left: 10, right: 210, top: 10, bottom: 110 });
  const dialogInner = make("div", dialog);
  const closeButton = make("button", dialog);
  dialog.queryMap.set(".dialog-close", closeButton);

  const fields = {};
  for (const id of ["dialog-title", "dialog-category", "dialog-summary", "dialog-role", "dialog-purpose", "dialog-note", "dialog-links"]) {
    fields[id] = make("p", dialogInner);
  }

  const projectButtons = {};
  for (const id of ["compass", "virtualreg", "missing"]) {
    const button = make("button", main);
    button.dataset.project = id;
    projectButtons[id] = button;
  }

  const copyButton = make("button", main);
  const copyStatus = make("p", main);
  const year = make("span", main);

  document.queryMap = new Map([
    [".menu-toggle", menuToggle],
    ["#navigation", navigation],
    ["#project-dialog", dialog],
    ["#copy-email", copyButton],
    ["#copy-status", copyStatus],
    ["#year", year],
    ...Object.entries(fields).map(([id, element]) => [`#${id}`, element]),
  ]);
  document.queryAllMap = new Map([
    ["[data-project]", Object.values(projectButtons)],
    ["main section[id]", sections],
  ]);
  document.createElement = (name) => make(name);

  const desktopQuery = make("media");
  let observer;
  class FakeIntersectionObserver {
    constructor(callback, options) {
      this.callback = callback;
      this.options = options;
      this.observed = [];
      observer = this;
    }
    observe(element) {
      this.observed.push(element);
    }
  }

  const navigator = {
    clipboard: clipboard === "missing" ? undefined : {
      writeText: async (text) => {
        if (clipboard === "reject") throw new Error("permission denied");
        copied.push(text);
      },
    },
  };

  runInNewContext(script, {
    document,
    navigator,
    projects,
    matchMedia: (query) => {
      assert.equal(query, "(min-width: 761px)");
      return desktopQuery;
    },
    IntersectionObserver: FakeIntersectionObserver,
    console: {
      warn: (...args) => warnings.push(args),
      error: (...args) => errors.push(args),
    },
  });

  return {
    document, body, menuToggle, navigation, navLinks, dialog, dialogInner, closeButton,
    fields, projectButtons, copyButton, copyStatus, year, sections, outside,
    desktopQuery, warnings, errors, copied,
    get focused() {
      return harness.focused;
    },
    set focused(value) {
      harness.focused = value;
    },
    get observer() {
      return observer;
    },
    get isMenuOpen() {
      return menuToggle.getAttribute("aria-expanded") === "true";
    },
  };
}

test("year is filled in on load", () => {
  const page = createPage();
  assert.equal(page.year.textContent, String(new Date().getFullYear()));
});

test("menu toggles, and closes on link click, outside click, Escape and desktop resize", async () => {
  const page = createPage();
  assert.equal(page.isMenuOpen, false);

  await page.menuToggle.dispatch("click");
  assert.equal(page.isMenuOpen, true);
  assert.equal(page.menuToggle.getAttribute("aria-label"), "Close navigation");
  assert.ok(page.navigation.classList.contains("is-open"));

  await page.menuToggle.dispatch("click");
  assert.equal(page.isMenuOpen, false);
  assert.equal(page.menuToggle.getAttribute("aria-label"), "Open navigation");
  assert.ok(!page.navigation.classList.contains("is-open"));

  await page.menuToggle.dispatch("click");
  await page.navLinks.work.dispatch("click");
  assert.equal(page.isMenuOpen, false);

  await page.menuToggle.dispatch("click");
  await page.outside.dispatch("click");
  assert.equal(page.isMenuOpen, false);

  await page.menuToggle.dispatch("click");
  await page.document.dispatch("keydown", { key: "Escape" });
  assert.equal(page.isMenuOpen, false);
  assert.equal(page.focused, page.menuToggle);

  // Escape with a closed menu is a no-op (in particular, it steals no focus).
  page.focused = null;
  await page.document.dispatch("keydown", { key: "Escape" });
  assert.equal(page.focused, null);

  await page.menuToggle.dispatch("click");
  assert.equal(page.isMenuOpen, true);
  await page.desktopQuery.dispatch("change");
  assert.equal(page.isMenuOpen, false);
});

test("opening a project fills the dialog, links out safely, and restores focus on close", async () => {
  const page = createPage();
  await page.projectButtons.compass.dispatch("click");

  assert.equal(page.dialog.open, true);
  assert.ok(page.body.classList.contains("dialog-open"));
  assert.equal(page.focused, page.closeButton);
  for (const key of ["title", "category", "summary", "role", "purpose", "note"]) {
    assert.equal(page.fields[`dialog-${key}`].textContent, projects.compass[key], key);
  }
  assert.equal(page.fields["dialog-links"].children.length, 1);
  const [link] = page.fields["dialog-links"].children;
  assert.equal(link.href, projects.compass.link.url);
  assert.equal(link.target, "_blank");
  assert.equal(link.rel, "noopener noreferrer");
  assert.equal(link.getAttribute("aria-label"), `${projects.compass.link.label} (opens in a new tab)`);

  await page.closeButton.dispatch("click");
  assert.equal(page.dialog.open, false);
  assert.ok(!page.body.classList.contains("dialog-open"));
  assert.equal(page.focused, page.projectButtons.compass);
});

test("a project without a link leaves the dialog links empty, and an unknown project does not open it", async () => {
  const page = createPage();
  await page.projectButtons.virtualreg.dispatch("click");
  assert.equal(page.dialog.open, true);
  assert.equal(page.fields["dialog-title"].textContent, projects.virtualreg.title);
  assert.equal(page.fields["dialog-links"].children.length, 0);
  await page.closeButton.dispatch("click");

  await page.projectButtons.missing.dispatch("click");
  assert.equal(page.dialog.open, false);
  assert.equal(page.errors.length, 1);
  assert.match(String(page.errors[0][0]), /missing/);
});

test("dialog closes on Escape and on backdrop click, but not on clicks inside it", async () => {
  const page = createPage();
  await page.projectButtons.compass.dispatch("click");
  await page.dialogInner.dispatch("click");
  assert.equal(page.dialog.open, true);
  await page.dialog.dispatch("click", { clientX: 100, clientY: 60 });
  assert.equal(page.dialog.open, true);

  const event = await page.dialog.dispatch("keydown", { key: "Escape" });
  assert.equal(event.defaultPrevented, true);
  assert.equal(page.dialog.open, false);
  assert.equal(page.focused, page.projectButtons.compass);

  await page.projectButtons.compass.dispatch("click");
  await page.dialog.dispatch("click", { clientX: 5, clientY: 60 });
  assert.equal(page.dialog.open, false);
});

test("scroll-spy marks only the intersecting section's nav link", () => {
  const page = createPage();
  assert.equal(page.observer.options.rootMargin, "-15% 0px -65% 0px");
  assert.deepEqual(page.observer.observed, page.sections);

  page.observer.callback([{ target: page.sections[1], isIntersecting: true }]);
  assert.equal(page.navLinks.work.getAttribute("aria-current"), "location");
  assert.equal(page.navLinks.about.getAttribute("aria-current"), null);

  // A section with no nav link (home) clears the marker; non-intersecting entries are ignored.
  page.observer.callback([{ target: page.sections[0], isIntersecting: false }]);
  assert.equal(page.navLinks.work.getAttribute("aria-current"), "location");
  page.observer.callback([{ target: page.sections[0], isIntersecting: true }]);
  assert.equal(page.navLinks.work.getAttribute("aria-current"), null);
});

test("copy-email reports success, and falls back gracefully when the clipboard is denied or missing", async () => {
  const okPage = createPage({ clipboard: "ok" });
  await okPage.copyButton.dispatch("click");
  assert.deepEqual(okPage.copied, ["firofame@gmail.com"]);
  assert.match(okPage.copyStatus.textContent, /Email copied/);

  for (const clipboard of ["reject", "missing"]) {
    const page = createPage({ clipboard });
    await page.copyButton.dispatch("click");
    assert.deepEqual(page.copied, []);
    assert.match(page.copyStatus.textContent, /Select firofame@gmail\.com to copy/);
    assert.equal(page.warnings.length, 1);
  }
});
