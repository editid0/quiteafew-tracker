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

## Checking the script a website serves

Every version ever published is listed, with its SHA-256, in `releases.json` here and on
https://quiteafew.com/transparency. To check the script a website loads:

```sh
npx quiteafew-verify https://stats.example.com/script.js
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
| `src/tracker.ts` | The script itself. |
| `src/main.ts` | The entry point: finds its own tag and starts. |
| `bundle.ts`, `build.ts` | The esbuild settings and the build. |
| `dist/script.js` | What websites load. `dist/script.readable.js` is the same code unminified. |
| `releases.json` | Every published version: date, SHA-256 and size. |
| `index.js`, `index.d.ts` | The helpers above. |

This repository is a copy of the tracker in Quite a Few's own repository, published with each release.

MIT licence.
