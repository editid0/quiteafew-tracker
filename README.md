# quiteafew

The tracking script of [Quite a Few](https://quiteafew.com), cookie-free website analytics that runs on your own
domain: its source, a reproducible build so anyone can check the script a website serves, and small typed helpers
for custom events.

The script sets no cookies, stores nothing on the visitor's device and sends no personal data. Websites load it from
their own domain, so it isn't meant to be bundled into your code: add the tag from your website's **Installation**
page instead.

```html
<script defer src="https://stats.example.com/script.js" data-site="SITE_ID"></script>
```

Install guides for each framework: https://quiteafew.com/docs/install

## Custom events from your code

```sh
npm install quiteafew
```

```ts
import { track } from "quiteafew";

track("Signup", { props: { plan: "pro" } });
track("Purchase", { revenue: { amount: 49.99, currency: "USD" } });
```

Calls made before the script has loaded are queued, and every helper does nothing on the server, so they're safe in
server-rendered frameworks. Also exported: `pageview()`, `consent(granted)`, `status()`, `optOut()` and `optIn()`.
Importing the package also types `window.quiteafew`.

Never put personal data in events: no emails, names, user IDs or anything a visitor typed. Everything the script
accepts: https://quiteafew.com/docs/tracking

## Optional companion scripts

Eight extra scripts load from the same address and are never required. Each is a separate file with its own hash in
`releases.json`, sets no cookies and sends no personal data.

- `banner.js`: privacy banner and drawer that says what is counted.
- `ux.js`: rage clicks, dead clicks and section views.
- `feedback.js`: "Was this page helpful?" with preset reasons and no free text.
- `badge.js`: shows the website's visitor count from a public shared link.
- `media.js`: video and audio plays and progress, code copies and articles read.
- `forms.js`: form starts, steps and abandonment by field name, never by value.
- `experiments.js`: A/B tests that keep the variant in `sessionStorage` until the tab closes.
- `search.js`: on-site searches, with emails and long numbers removed.

Attributes for each: https://quiteafew.com/docs/tracking#optional-companion-scripts

## Checking the script a website serves

Every version ever published is listed, with its SHA-256, in `releases.json` here and on
https://quiteafew.com/transparency. To check the script a website loads:

```sh
npx quiteafew-verify https://stats.example.com/script.js
# Optional companion scripts, such as banner.js, ux.js, feedback.js, badge.js, media.js, forms.js,
# experiments.js and search.js:
npx quiteafew-verify https://stats.example.com/banner.js
```

To check that the published script is built from this source:

```sh
git clone https://github.com/editid0/quiteafew-tracker && cd quiteafew-tracker
npm ci && npm run build && npm run verify
```

The build is deterministic for a given source and `package-lock.json`. The server adds a one-line comment naming its
instance above the script, which isn't part of the hash; `verify` drops it.

## What's here

| Path | What it is |
| --- | --- |
| `src/tracker.ts` | The core tracking script. |
| `src/main.ts` | The core entry point: finds its own tag and starts. |
| `src/banner.ts`, `src/banner-main.ts` | Optional privacy/consent banner companion script (`banner.js`). |
| `src/ux.ts`, `src/ux-main.ts` | Optional rage-click, dead-click and section-view companion script (`ux.js`). |
| `src/feedback.ts`, `src/feedback-main.ts` | Optional "Was this page helpful?" companion script (`feedback.js`). |
| `src/badge.ts`, `src/badge-main.ts` | Optional visitor-count badge for a shared link (`badge.js`). |
| `src/media.ts`, `src/media-main.ts` | Optional video, audio, code-copy and article-read companion script (`media.js`). |
| `src/forms.ts`, `src/forms-main.ts` | Optional anonymous form funnel companion script (`forms.js`). |
| `src/experiments.ts`, `src/experiments-main.ts` | Optional cookieless A/B test companion script (`experiments.js`). |
| `src/search.ts`, `src/search-main.ts` | Optional on-site search companion script (`search.js`). |
| `bundle.ts`, `build.ts` | The esbuild settings and the build. |
| `dist/<name>.js` | What websites load: `script.js` and the 8 companions (each with a `.readable.js` unminified copy). |
| `releases.json` | Every published version: date, SHA-256 and size. |
| `index.js`, `index.d.ts` | The helpers above. |

This repository is a copy of the tracker in Quite a Few's own repository, published with each release.

MIT licence.
