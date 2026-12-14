# Firoz Ahmed — professional portfolio

A responsive, employer-facing portfolio built with HTML, CSS, JavaScript, and Vite. No framework, external fonts, stock photos, analytics, or backend services are required.

## Run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite.

## Validate and publish

```sh
npm test
npm run build
npm run preview
```

Publish the generated `dist/` directory to any static hosting provider. Relative asset URLs support deployment at either a domain root or a subdirectory. Both the portfolio and résumé are included in the production build.

### GitHub Pages

The public repository is hosted at https://github.com/firofame/firoz and the website at https://firofame.github.io/firoz/.

In the repository's **Settings > Pages**, the publishing source must be **GitHub Actions**. The [Pages workflow](./.github/workflows/pages.yml) installs dependencies, runs tests, builds the site, and deploys only `dist/` whenever `main` is updated. It can also be run manually from the **Actions** tab.

Local `AGENTS.md` instruction files and environment files are ignored by Git. Keep personal context out of tracked files and `public/`, whose contents Vite copies into the published build. The workflow rejects instruction files in the repository or deployment output. Ignoring a file does not remove it from existing Git history.

The professional contact details displayed in the portfolio and résumé remain public by design.

## Content and behavior

- [index.html](./index.html): profile, selected work, career timeline, skills, and contact links.
- [src/projects.js](./src/projects.js): project dialog content. Keep project IDs aligned with the cards in the page.
- [src/styles.css](./src/styles.css): responsive design, CSS illustrations, reduced-motion support, and dialog styling.
- [resume.html](./resume.html): printable professional résumé. Use **Print / Save as PDF** and choose the browser's PDF destination.
- [src/resume.css](./src/resume.css): résumé screen and A4 print layouts. It imports `styles.css`, so each page ships a single stylesheet and the portfolio skips résumé-only rules.
- [src/main.js](./src/main.js): mobile navigation, active section links, accessible native dialogs, clipboard feedback, and copyright year.
- [public/theme.js](./public/theme.js): shared theme initialization and preference handling, loaded before styles on both pages to avoid a light-theme flash. Production builds inline it (see [vite.config.js](./vite.config.js)) to avoid a render-blocking request.
- [public/og-image.png](./public/og-image.png), [public/sitemap.xml](./public/sitemap.xml), [public/robots.txt](./public/robots.txt): social preview image and crawler files. Canonical, Open Graph, and JSON-LD `Person` metadata in both pages use the absolute site URL `https://firofame.github.io/firoz/`; update them together if the site moves. [tests/seo.test.js](./tests/seo.test.js) keeps them consistent.

Both pages default to the system color theme and follow operating-system changes live. The monitor, sun, and moon icon buttons choose **System / Light / Dark**, with the selected preference highlighted. Each button has an accessible name, a tooltip, and a pressed state, and supports keyboard activation. Manual overrides are remembered in local storage and synchronized across open tabs. Choosing **System** clears the override. If storage is unavailable, theme switching still works for the current page and logs a warning. Résumé printing always uses a light layout regardless of the screen theme.

Contact buttons use the visitor's email application; there is no form that pretends to submit. Clipboard failure displays an explicit manual-copy alternative. Dialogs support Escape, backdrop dismissal, keyboard focus containment, and focus return.

The copy uses the supplied professional profile, with Lead Engineer as the current designation. Do not add unverified business metrics, endorsements, per-project implementation claims, or skills. Illustrations are concepts, not actual client interfaces. The public portfolio intentionally omits family details, date of birth, religion, passport information, internal employee records, and work contact information.

Before public launch, review the project names for employer/client confidentiality requirements and verify that the résumé and contact information are current.
