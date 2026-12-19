/**
 * Quite a Few on-site search intent (opt-in companion to script.js, loaded as search.js).
 *
 * What visitors look for on your site, sent as an ordinary custom event through `window.quiteafew(name, { props })`, so
 * every rule of the main script applies unchanged: consent mode, Global Privacy Control, opt-out, Do Not Track, excluded
 * paths, automated-browser filtering. If search.js loads first it queues onto the same `quiteafew.q` the pre-load stub
 * uses.
 *
 *   "Site Search"  props.query, props.path, and when known props.results, props.zeroResults
 *
 *   data-search="forms params"  (default: both; list only the ones you want; the JavaScript API is always available)
 *
 *   forms   a <form data-quiteafew-search> (or any form containing an element with that attribute) is read when it is
 *           submitted. An <input data-quiteafew-search="live"> is read after the visitor stopped typing for
 *           data-debounce ms (default 800; set it on the input or on the script tag), for search-as-you-type boxes
 *           without a form submit.
 *           Result count: if the page has an element [data-quiteafew-search-results], its integer attribute value (or,
 *           failing that, its numeric text) is read after a 300 ms settle window and sent as results / zeroResults.
 *           Without such an element the event is sent right away, without a count.
 *   params  data-param="q,search,query": those query-string parameters are read on load and on single-page-app
 *           navigation (pushState, popstate, hashchange).
 *   API     window.quiteafewSearch(query, results?) and window.quiteafewSearch.destroy().
 *
 * Privacy: queries are free text typed by people, so they pass through sanitizeQuery before they leave the browser: lower
 * cased, whitespace collapsed, email addresses and long digit runs (phone, order and card numbers) replaced by
 * placeholders, capped at 80 characters. Only the one search field is read: nothing else in the form, no password,
 * hidden or file fields, no cookies or identifiers. The same query twice in a row on one page is sent once. Nothing here
 * ever throws into the host page.
 */

type Props = Record<string, string | number | boolean>;
type Win = Window & typeof globalThis;
type Track = ((name: string, options?: { props?: Props }) => void) & { pageview?: unknown; q?: unknown[] };

export type SiteSearch = ((query: string, results?: number) => void) & { destroy: () => void };

const MAX_QUEUE = 50;
const MAX_QUERY = 80;
const SETTLE_MS = 300;
/** A navigation this soon after a search is the search itself (form submit, then pushState to ?q=…), not a new page. */
const NAV_WINDOW_MS = 2000;
const RESULTS = "[data-quiteafew-search-results]";
const MARKED = "[data-quiteafew-search]";
const LIVE = '[data-quiteafew-search="live"]';
const UNREADABLE = /^(password|hidden|file|checkbox|radio|button|submit|reset|image|range|color)$/;
/** Where a search field is looked for in a marked form that doesn't point at one itself. */
const FIELD_GUESSES = ['input[type="search"]', 'input[name="q"]', 'input[name="query"]', 'input[name="search"]', 'input[name="s"]', "input:not([type])", 'input[type="text"]'];

const EMAIL = /[^\s@<>()[\]"',;:]+@[^\s@<>()[\]"',;:]+\.[^\s@<>()[\]"',;:]+/g;
/** Six or more digits, even when split by single spaces, dashes or dots ("555-123-4567", "4111 1111 1111 1111"). */
const LONG_NUMBER = /\d(?:\)?[ .-]?\d){5,}/g;

/**
 * The query as it may be sent: trimmed, whitespace collapsed, lower-cased, emails replaced by "[email]", runs of six or
 * more digits by "[number]", at most 80 characters. Returns null when nothing meaningful (fewer than 2 characters) is left.
 */
export function sanitizeQuery(raw: string): string | null {
  try {
    if (typeof raw !== "string") return null;
    const q = raw
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .replace(EMAIL, "[email]")
      .replace(LONG_NUMBER, "[number]")
      .replace(/\s+/g, " ")
      .slice(0, MAX_QUERY)
      .trim();
    return q.length < 2 ? null : q;
  } catch {
    return null;
  }
}

/** Sends through the main script, or queues like its pre-load stub when it hasn't loaded yet. Never throws. */
function emit(win: Win, name: string, props: Props) {
  try {
    const w = win as unknown as { quiteafew?: Track };
    let t = w.quiteafew;
    if (typeof t !== "function") {
      const stub: Track = function () {
        (stub.q = stub.q || []).push(arguments);
      };
      t = w.quiteafew = stub;
    }
    if (typeof t.pageview !== "function" && (t.q?.length ?? 0) >= MAX_QUEUE) return;
    t(name, { props });
  } catch {
    /* tracking must never break the page */
  }
}

export function initSearch(script: HTMLScriptElement | null, win: Win = window): SiteSearch | undefined {
  try {
    if (!script) return;
    const w = win as unknown as { __quiteafewSearch?: SiteSearch; quiteafewSearch?: SiteSearch };
    if (w.__quiteafewSearch) return w.__quiteafewSearch;
    const doc = win.document;
    const attr = (name: string) => script.getAttribute("data-" + name);
    const features = new Set((attr("search") ?? "forms params").toLowerCase().split(/[\s,]+/));
    const paramNames = (attr("param") ?? "").split(/[\s,]+/).filter(Boolean).slice(0, 10);
    const debounceFor = (el: Element) => {
      const v = parseFloat(el.getAttribute("data-debounce") ?? attr("debounce") ?? "");
      return Number.isFinite(v) ? Math.min(10000, Math.max(0, v)) : 800;
    };

    const undo: (() => void)[] = [];
    /** Handlers run inside the host page's events: swallow everything. */
    const safe =
      <A extends unknown[]>(fn: (...args: A) => void) =>
      (...args: A) => {
        try {
          fn(...args);
        } catch {
          /* ignore */
        }
      };
    const listen = (target: EventTarget, type: string, fn: (e: never) => void, capture = false) => {
      const h = safe(fn as (e: Event) => void) as EventListener;
      target.addEventListener(type, h, capture);
      undo.push(() => target.removeEventListener(type, h, capture));
    };
    const pathname = () => win.location.pathname;

    // Timers still waiting to fire. On pagehide they run at once with `final` set, so a query typed just before leaving
    // isn't lost (and isn't sent with a stale result count).
    const timers = new Map<number, (final: boolean) => void>();
    const later = (ms: number, fn: (final: boolean) => void): number => {
      const id = win.setTimeout(
        safe(() => {
          timers.delete(id);
          fn(false);
        }),
        ms,
      ) as unknown as number;
      timers.set(id, fn);
      return id;
    };
    const cancel = (id: number | undefined) => {
      if (id === undefined) return;
      win.clearTimeout(id);
      timers.delete(id);
    };
    const flush = () => {
      for (const id of [...timers.keys()]) {
        const fn = timers.get(id);
        cancel(id);
        if (fn) safe(fn)(true);
      }
    };

    // ---- Once-per-page bookkeeping: a page is the path (plus a "#/route" fragment for hash routers) --------------------
    const pageKey = () => pathname() + (/^#!?\//.test(win.location.hash) ? win.location.hash : "");
    let page = pageKey();
    let lastQuery = "";
    let lastAt = 0;
    const sync = () => {
      const k = pageKey();
      if (k === page) return;
      page = k;
      if (Date.now() - lastAt > NAV_WINDOW_MS) lastQuery = "";
    };

    const resultsElement = () => doc.querySelector(RESULTS);
    const readResults = (): number | undefined => {
      try {
        const el = resultsElement();
        if (!el) return;
        const fromAttr = (el.getAttribute("data-quiteafew-search-results") ?? "").trim();
        const text = fromAttr || (el.textContent ?? "").trim().replace(/,/g, "");
        return /^\d{1,9}$/.test(text) ? parseInt(text, 10) : undefined;
      } catch {
        return;
      }
    };

    const send = (query: string, path: string, results?: number) => {
      emit(win, "Site Search", {
        query,
        path,
        ...(results !== undefined ? { results, zeroResults: results === 0 } : {}),
      });
    };

    /**
     * Sanitises and sends a query unless it repeats the previous one on this page. With `settle`, a result count on the
     * page is waited for (unless `final`: the page is going away).
     */
    const record = (raw: string, settle: boolean, final = false) => {
      const query = sanitizeQuery(raw);
      if (!query) return;
      sync();
      if (query === lastQuery) return;
      lastQuery = query;
      lastAt = Date.now();
      const path = pathname();
      if (settle && !final && resultsElement()) {
        later(SETTLE_MS, (last) => send(query, path, last ? undefined : readResults()));
      } else {
        send(query, path);
      }
    };

    // ---- Forms and live inputs --------------------------------------------------------------------------------------
    const readable = (el: Element | null | undefined): el is HTMLInputElement =>
      !!el && el.tagName === "INPUT" && !UNREADABLE.test((el.getAttribute("type") ?? "text").toLowerCase());
    const fieldOf = (form: Element): HTMLInputElement | undefined => {
      for (const el of Array.from(form.querySelectorAll(MARKED))) if (readable(el)) return el;
      for (const sel of FIELD_GUESSES) {
        const el = form.querySelector(sel);
        if (readable(el)) return el;
      }
      return;
    };

    if (features.has("forms")) {
      listen(
        doc,
        "submit",
        (e: Event) => {
          const form = e.target as Element | null;
          if (!form || form.tagName !== "FORM") return;
          if (!form.matches(MARKED) && !form.querySelector(MARKED)) return;
          const field = fieldOf(form);
          if (field) record(field.value, true);
        },
        true,
      );

      const live = new WeakMap<Element, number>();
      listen(
        doc,
        "input",
        (e: Event) => {
          const el = e.target as Element | null;
          if (!el || !el.matches?.(LIVE) || !readable(el)) return;
          cancel(live.get(el));
          live.set(
            el,
            later(debounceFor(el), (final) => record((el as HTMLInputElement).value, true, final)),
          );
        },
        true,
      );
    }
    listen(win, "pagehide", flush);

    // ---- URL query parameters ---------------------------------------------------------------------------------------
    const checkParams = () => {
      if (!paramNames.length) return;
      sync();
      const params = new win.URLSearchParams(win.location.search);
      for (const name of paramNames) {
        const value = params.get(name);
        if (value) return record(value, true);
      }
    };

    // ---- Single-page-app navigation -----------------------------------------------------------------------------------
    const history = win.history;
    const origPush = history.pushState;
    const patched = function (this: History, ...args: Parameters<History["pushState"]>) {
      const result = origPush.apply(this, args);
      safe(sync)();
      if (features.has("params")) safe(checkParams)();
      return result;
    };
    history.pushState = patched;
    undo.push(() => {
      if (history.pushState === patched) history.pushState = origPush;
    });
    if (features.has("params")) {
      listen(win, "popstate", checkParams);
      listen(win, "hashchange", checkParams);
      checkParams();
    } else {
      listen(win, "popstate", sync);
      listen(win, "hashchange", sync);
    }

    // ---- Programmatic API ---------------------------------------------------------------------------------------------
    const api = ((query: string, results?: number) => {
      try {
        const q = sanitizeQuery(query);
        if (!q) return;
        sync();
        if (q === lastQuery) return;
        lastQuery = q;
        lastAt = Date.now();
        const n = typeof results === "number" && Number.isFinite(results) && results >= 0 ? Math.floor(results) : undefined;
        send(q, pathname(), n);
      } catch {
        /* ignore */
      }
    }) as SiteSearch;
    api.destroy = () => {
      undo.splice(0).forEach(safe((f: () => void) => f()));
      [...timers.keys()].forEach(cancel);
      if (w.__quiteafewSearch === api) delete w.__quiteafewSearch;
      if (w.quiteafewSearch === api) delete w.quiteafewSearch;
    };
    w.__quiteafewSearch = api;
    w.quiteafewSearch = api;
    return api;
  } catch {
    return;
  }
}
