(() => {
  const storageKey = "theme-preference";
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  let controls = [];

  function parsePreference(value) {
    if (value === null) return "system";
    if (["system", "light", "dark"].includes(value)) return value;
    console.warn("Ignoring invalid theme preference:", value);
    return "system";
  }

  let preference = "system";
  try {
    preference = parsePreference(window.localStorage.getItem(storageKey));
  } catch (error) {
    console.warn("Could not read theme preference:", error);
  }

  function applyTheme() {
    const theme = preference === "system" ? (systemTheme.matches ? "dark" : "light") : preference;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#181d18" : "#f8f7f2";
    controls.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.themePreference === preference));
    });
  }

  applyTheme();
  systemTheme.addEventListener("change", () => {
    if (preference === "system") applyTheme();
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== storageKey && event.key !== null) return;
    preference = parsePreference(event.newValue);
    applyTheme();
  });

  document.addEventListener("DOMContentLoaded", () => {
    controls = document.querySelectorAll("[data-theme-preference]");
    applyTheme();
    controls.forEach((button) => {
      button.addEventListener("click", () => {
        preference = parsePreference(button.dataset.themePreference);
        applyTheme();
        try {
          if (preference === "system") window.localStorage.removeItem(storageKey);
          else window.localStorage.setItem(storageKey, preference);
        } catch (error) {
          console.warn("Could not save theme preference:", error);
        }
      });
    });
  });
})();
