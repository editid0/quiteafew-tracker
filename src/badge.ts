/**
 * Quite a Few public badge (badge.js): shows a website's own visitor count, page views or live readers on the page.
 *
 *   <script defer src="https://stats.example.com/badge.js" data-token="<shared link token>"></script>
 *   <span data-quiteafew-badge></span>          (where to show it; data-floating="true" puts one in a corner instead)
 *
 * The numbers come from a shared link (Share in the dashboard): `${data-app}/api/share/<data-token>/stats`, with
 * data-app defaulting to https://quiteafew.com, or from any URL in data-api that answers with
 * { visitors?, pageviews?, live? }. The request carries ?period= (data-period, default "30d") and, with
 * data-page="true", &path= for the current page. It sends no cookies and reads nothing from the visitor.
 *
 * data-metric: "visitors" (default), "pageviews" or "live", with data-label to change the word after the number
 * (default "visitors", "views", "reading now"). A [data-quiteafew-badge] element can set its own data-metric and
 * data-label, so one request can fill several badges. data-compact="true" writes 1.2k instead of 1,240.
 * data-refresh (seconds, at least 30) updates a live count, paused while the tab is hidden. data-link (http or https)
 * makes the badge a link, for example to the public dashboard.
 *
 * If the request fails or the number is missing, the badge stays hidden: nothing broken shows on the page. It never
 * throws into the page and does nothing the second time it's included. window.quiteafewBadge.refresh() fetches again
 * (and picks up badges added since); destroy() removes everything it added.
 *
 * Options: data-position ("bottom-right", "bottom-left") for the floating badge, data-theme ("auto", "light", "dark"),
 * data-unstyled="true" (plain elements in the page with data-quiteafew-part attributes and no styles, for strict CSPs).
 */

type Win = Window & typeof globalThis;
export type BadgeMetric = "visitors" | "pageviews" | "live";
export type BadgeStats = { visitors?: number; pageviews?: number; live?: number };
export type BadgeController = {
  /** Fetches the numbers again, and fills any [data-quiteafew-badge] added since. */
  refresh: () => void;
  /** Removes everything badge.js added to the page and stops refreshing. */
  destroy: () => void;
};

const GLOBAL = "quiteafewBadge";
const TARGET = "[data-quiteafew-badge]";
const DEFAULT_APP = "https://quiteafew.com";
const MIN_REFRESH_S = 30;
const LABELS: Record<BadgeMetric, [one: string, many: string]> = {
  visitors: ["visitor", "visitors"],
  pageviews: ["view", "views"],
  live: ["reading now", "reading now"],
};

const LIGHT = "--bg:#fff;--fg:#1c1f1e;--mu:#525a56;--bd:#d6dad8;--ac:#14795a;--sh:0 8px 24px rgba(0,0,0,.12)";
const DARK = "--bg:#1b1e1d;--fg:#eceeed;--mu:#aeb4b1;--bd:#3a403d;--ac:#41a983;--sh:0 8px 24px rgba(0,0,0,.5)";
// Colours from docs/brand.md (the same tokens as banner.js); text is ≥ 4.5:1 on the badge in both themes.
const CSS = `:host{all:initial;display:inline-block;vertical-align:middle}
.root{${LIGHT};font:12px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--fg)}
@media (prefers-color-scheme:dark){.root:not([data-theme=light]){${DARK}}}
.root[data-theme=dark]{${DARK}}
*{box-sizing:border-box}
[hidden]{display:none!important}
.badge{display:inline-flex;align-items:baseline;gap:4px;background:var(--bg);color:var(--fg);border:1px solid var(--bd);border-radius:999px;padding:2px 10px;text-decoration:none;white-space:nowrap}
a.badge{cursor:pointer}
a.badge:hover{border-color:var(--ac)}
a.badge:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.value{font-weight:600;font-variant-numeric:lining-nums tabular-nums}
.label{color:var(--mu)}
[data-metric=live] .value::before{content:"";display:inline-block;width:6px;height:6px;margin-right:6px;border-radius:999px;background:var(--ac);vertical-align:middle}
[data-mode=floating] .badge{position:fixed;z-index:2147482000;bottom:16px;right:16px;box-shadow:var(--sh)}
[data-mode=floating][data-position=bottom-left] .badge{right:auto;left:16px}`;

/** 1240 → "1,240"; compact: 1240 → "1.2k", 2500000 → "2.5M". */
export function formatCount(n: number, compact = false): string {
  const v = Math.max(0, Math.round(n));
  if (!compact || v < 1000) return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const units = ["k", "M", "B"];
  for (let i = 0; i < units.length; i++) {
    const scaled = v / 1000 ** (i + 1);
    // One decimal below 100 (1.2k, 12.5k), whole numbers above (125k); rounding up to 1000 moves to the next unit.
    const shown = Math.round(scaled * 10) / 10 >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10;
    if (shown < 1000 || i === units.length - 1) return String(shown) + units[i];
  }
  return String(v);
}

export function initBadge(script: HTMLScriptElement | null, win: Win = window): BadgeController | undefined {
  try {
    if (!script) return;
    const existing = (win as unknown as Record<string, BadgeController | undefined>)[GLOBAL];
    if (existing) return existing;
    return create(script, win);
  } catch (err) {
    try {
      win.console?.warn?.("[quiteafew] badge not shown:", err);
    } catch {
      /* nothing to report to */
    }
  }
}

const isMetric = (m: string | null): m is BadgeMetric => m === "visitors" || m === "pageviews" || m === "live";

function create(script: HTMLScriptElement, win: Win): BadgeController {
  const doc = win.document;
  const attr = (name: string) => script.getAttribute("data-" + name);
  const unstyled = attr("unstyled") === "true";
  const theme = /^(light|dark)$/.test(attr("theme") || "") ? attr("theme")! : "auto";
  const position = attr("position") === "bottom-left" ? "bottom-left" : "bottom-right";
  const metric: BadgeMetric = isMetric(attr("metric")) ? (attr("metric") as BadgeMetric) : "visitors";
  const compact = attr("compact") === "true";
  const floating = attr("floating") === "true";
  /** An absolute http(s) URL from a data attribute, or "" (never javascript: or data: URLs). */
  const httpUrl = (value: string | null) => {
    try {
      if (!value) return "";
      const u = new URL(value, win.location.href);
      return /^https?:$/.test(u.protocol) ? u.href : "";
    } catch {
      return "";
    }
  };
  const link = httpUrl(attr("link"));

  /** The stats URL, or "" when neither data-api nor data-token is usable. */
  const statsUrl = (): string => {
    let base = "";
    if (attr("api")) base = httpUrl(attr("api"));
    else {
      const token = (attr("token") || "").trim();
      const app = httpUrl(attr("app") || DEFAULT_APP);
      if (token && app) base = new URL("api/share/" + encodeURIComponent(token) + "/stats", app.replace(/\/*$/, "/")).href;
    }
    if (!base) return "";
    const u = new URL(base);
    u.searchParams.set("period", (attr("period") || "").trim() || "30d");
    if (attr("page") === "true") u.searchParams.set("path", win.location.pathname);
    return u.href;
  };

  /** Event handlers and callbacks must never throw into the page. */
  const safe =
    <A extends unknown[]>(fn: (...args: A) => void) =>
    (...args: A) => {
      try {
        fn(...args);
      } catch (err) {
        win.console?.warn?.("[quiteafew] badge:", err);
      }
    };

  type Mounted = { host: HTMLElement; badge: HTMLElement; value: HTMLElement; label: HTMLElement; metric: BadgeMetric; customLabel: string | null };
  const mounted = new Map<Element | null, Mounted>(); // null: the floating badge

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, part: string, parent: Node): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag);
    e.setAttribute("data-quiteafew-part", part);
    if (!unstyled) e.className = part;
    parent.appendChild(e);
    return e;
  };

  function mount(target: Element | null): Mounted {
    const host = doc.createElement("span");
    host.setAttribute("data-quiteafew-badge-widget", "");
    let root: HTMLElement = host;
    if (!unstyled) {
      const shadow = host.attachShadow({ mode: "open" });
      let adopted = false;
      try {
        const sheet = new win.CSSStyleSheet();
        sheet.replaceSync(CSS);
        shadow.adoptedStyleSheets = [sheet];
        adopted = true;
      } catch {
        /* older browsers: a <style> element, with the script's nonce for CSPs that use one */
      }
      if (!adopted) {
        const style = doc.createElement("style");
        if (script.nonce) style.nonce = script.nonce;
        style.textContent = CSS;
        shadow.appendChild(style);
      }
      root = el("span", "root", shadow);
    }
    const own = target?.getAttribute("data-metric") ?? null;
    const m = isMetric(own) ? own : metric;
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-mode", target ? "inline" : "floating");
    root.setAttribute("data-position", position);
    root.setAttribute("data-metric", m);
    const badge = link ? el("a", "badge", root) : el("span", "badge", root);
    if (link) (badge as HTMLAnchorElement).href = link;
    badge.hidden = true; // until there's a number to show
    const value = el("span", "value", badge);
    badge.appendChild(doc.createTextNode(" "));
    const label = el("span", "label", badge);
    (target || doc.body).appendChild(host);
    const entry: Mounted = { host, badge, value, label, metric: m, customLabel: target?.getAttribute("data-label") || attr("label") };
    mounted.set(target, entry);
    return entry;
  }

  /** Adds a badge to each [data-quiteafew-badge] not filled yet, or the floating one if asked for and there are none. */
  function scan() {
    // Forget badges whose element has left the page (a single-page app re-rendering).
    mounted.forEach((m, target) => {
      if (target && !target.isConnected) {
        m.host.remove();
        mounted.delete(target);
      }
    });
    const targets = Array.prototype.slice.call(doc.querySelectorAll(TARGET)) as Element[];
    for (const t of targets) if (!mounted.has(t)) mount(t);
    const float = mounted.get(null);
    if (targets.length && float) {
      float.host.remove();
      mounted.delete(null);
    } else if (!targets.length && floating && !float && doc.body) mount(null);
  }

  function show(stats: BadgeStats | null) {
    mounted.forEach((m) => {
      const n = stats ? stats[m.metric] : undefined;
      if (typeof n !== "number" || !Number.isFinite(n) || n < 0) {
        m.badge.hidden = true;
        return;
      }
      m.value.textContent = formatCount(n, compact);
      m.label.textContent = m.customLabel || LABELS[m.metric][Math.round(n) === 1 ? 0 : 1];
      m.badge.hidden = false;
    });
  }

  let seq = 0;
  let destroyed = false;
  function load() {
    scan();
    if (!mounted.size) return;
    const url = statsUrl();
    if (!url || typeof win.fetch !== "function") return show(null);
    const id = ++seq;
    const done = safe((data: BadgeStats | null) => {
      if (destroyed || id !== seq) return;
      show(data && typeof data === "object" ? data : null);
    });
    try {
      win
        .fetch(url, { credentials: "omit", headers: { accept: "application/json" } })
        .then((res) => (res.ok ? res.json() : null))
        .then(done, () => done(null));
    } catch {
      done(null);
    }
  }

  // A live count updates every data-refresh seconds while the tab is visible.
  const refreshS = parseFloat(attr("refresh") || "");
  const usesLive = () => metric === "live" || Array.from(mounted.values()).some((m) => m.metric === "live");
  let timer: number | undefined;
  const stop = () => {
    if (timer !== undefined) win.clearInterval(timer);
    timer = undefined;
  };
  const start = () => {
    stop();
    if (!Number.isFinite(refreshS) || refreshS <= 0 || !usesLive() || doc.visibilityState === "hidden") return;
    timer = win.setInterval(safe(load), Math.max(MIN_REFRESH_S, refreshS) * 1000) as unknown as number;
  };
  const onVisibility = safe(() => {
    if (doc.visibilityState === "hidden") return stop();
    if (timer === undefined && Number.isFinite(refreshS) && refreshS > 0 && usesLive()) {
      load(); // catch up on what was missed while hidden
      start();
    }
  });
  doc.addEventListener("visibilitychange", onVisibility);

  const begin = safe(() => {
    if (destroyed) return;
    load();
    start();
  });
  if (doc.readyState === "loading" || !doc.body) doc.addEventListener("DOMContentLoaded", begin, { once: true });
  else begin();

  const controller: BadgeController = {
    refresh: safe(() => {
      if (destroyed) return;
      load();
      start();
    }),
    destroy: safe(() => {
      destroyed = true;
      stop();
      doc.removeEventListener("visibilitychange", onVisibility);
      doc.removeEventListener("DOMContentLoaded", begin);
      mounted.forEach((m) => m.host.remove());
      mounted.clear();
      if ((win as unknown as Record<string, unknown>)[GLOBAL] === controller) delete (win as unknown as Record<string, unknown>)[GLOBAL];
    }),
  };
  (win as unknown as Record<string, unknown>)[GLOBAL] = controller;
  return controller;
}
