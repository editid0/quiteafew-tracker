/**
 * Quite a Few frustration & visibility signals (opt-in companion to script.js, loaded as ux.js).
 *
 * Three aggregate signals, each sent as an ordinary custom event through `window.quiteafew(name, { props })`, so every
 * rule of the main script applies unchanged: consent mode, Global Privacy Control, opt-out, Do Not Track, excluded paths,
 * automated-browser filtering. If ux.js loads first it queues onto the same `quiteafew.q` the pre-load stub uses.
 *
 *   data-ux="rage dead views" (default: all three; list only the ones you want)
 *
 *   rage   "Rage Click"   props.target, props.path   3+ clicks on one element within 1 s and 40 px
 *                         (data-rage-threshold, data-rage-window in ms)
 *   dead   "Dead Click"   props.target, props.path   a click on something that doesn't look clickable and nothing
 *                         happened afterwards: no navigation, DOM change, focus change or scroll
 *   views  "Section View" props.section, props.path  an element with data-quiteafew-view="name" stayed at least half
 *                         visible for half a second (data-view-threshold 0-1, data-view-ms)
 *
 * Privacy: no session replay, no pointer coordinates leave the browser, no input values or free text are read, no
 * cookies or identifiers. `target` is a short selector-like description (see describeElement). Each signal is sent at
 * most once per element (or section) per page; single-page-app navigations start the count again. Nothing here ever
 * throws into the host page.
 */

type Props = Record<string, string | number | boolean>;
type Win = Window & typeof globalThis;
type Track = ((name: string, options?: { props?: Props }) => void) & { pageview?: unknown; q?: unknown[] };

export type Ux = { destroy: () => void };

/** Elements that visibly respond to a click: a click on (or inside) one of these is never "dead". */
const INTERACTIVE =
  'a[href],button,input,select,textarea,label,summary,[role="button"],[role="link"],[role="tab"],[role="menuitem"],[role="checkbox"],[role="switch"],[role="option"],[contenteditable]:not([contenteditable="false"]),[onclick],[tabindex]:not([tabindex="-1"]),[data-quiteafew-event]';
const VIEW = "[data-quiteafew-view]";
/** Ids and classes that read as names, not generated values (UUIDs, hashes, counters). */
const SAFE_NAME = /^[a-z][a-z0-9_-]{0,29}$/i;
const GENERATED = /\d{3,}|[0-9a-f]{8,}|^(css|sc|jsx|svelte|astro|emotion)-/i;
/** Tailwind-style utilities ("px-4", "mt2") say nothing about what the element is. */
const UTILITY = /^-?[a-z]{1,3}-?\d/;
const MAX_QUEUE = 50;

/**
 * A short, safe description of an element, for the `target` prop: data-quiteafew-label if present, otherwise
 * `tag#id.class.class[aria-label="…"]` (at most 100 characters). Values, text content and anything that looks like an
 * email address or long free text are never included.
 */
export function describeElement(el: Element): string {
  try {
    const label = el.getAttribute("data-quiteafew-label")?.trim();
    if (label) return label.slice(0, 80);
    const tag = el.tagName.toLowerCase();
    let out = tag;
    const id = el.getAttribute("id") ?? "";
    if (SAFE_NAME.test(id) && !GENERATED.test(id)) out += "#" + id;
    let classes = 0;
    for (const c of (el.getAttribute("class") ?? "").split(/\s+/)) {
      if (classes >= 2) break;
      if (SAFE_NAME.test(c) && !GENERATED.test(c) && !UTILITY.test(c)) {
        out += "." + c;
        classes++;
      }
    }
    const aria = el.getAttribute("aria-label")?.trim() ?? "";
    if ((tag === "button" || tag === "a" || el.hasAttribute("role")) && aria && aria.length <= 40 && !/[@"\\]|\d{4,}/.test(aria)) {
      const withAria = `${out}[aria-label="${aria}"]`;
      if (withAria.length <= 100) out = withAria;
    }
    return out.slice(0, 100);
  } catch {
    return "unknown";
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

export function initUx(script: HTMLScriptElement | null, win: Win = window): Ux | undefined {
  try {
    if (!script) return;
    const w = win as unknown as { __quiteafewUx?: Ux };
    if (w.__quiteafewUx) return w.__quiteafewUx;
    const doc = win.document;
    const attr = (name: string) => script.getAttribute("data-" + name);
    const num = (name: string, fallback: number, min: number, max: number) => {
      const v = parseFloat(attr(name) ?? "");
      return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
    };
    const features = new Set((attr("ux") ?? "rage dead views").toLowerCase().split(/[\s,]+/));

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

    // Once-per-page bookkeeping. A page is the path (plus a "#/route" fragment for hash routers).
    const pageKey = () => pathname() + (/^#!?\//.test(win.location.hash) ? win.location.hash : "");
    let page = pageKey();
    const onReset: (() => void)[] = [];
    let raged = new WeakSet<Element>();
    let deadSeen = new WeakSet<Element>();
    let clicks: { t: number; x: number; y: number; el: Element }[] = [];
    onReset.push(() => {
      raged = new WeakSet();
      deadSeen = new WeakSet();
      clicks = [];
    });
    /** Starts the per-page state again if the page changed (also checked lazily, so replaceState is covered). */
    const sync = () => {
      const k = pageKey();
      if (k === page) return;
      page = k;
      onReset.forEach(safe((f: () => void) => f()));
    };

    // ---- Rage and dead clicks -------------------------------------------------------------------------------------
    const rage = features.has("rage");
    const MO = win.MutationObserver;
    // Without a MutationObserver "nothing happened" can't be told, so dead clicks are off rather than over-reported.
    const dead = features.has("dead") && typeof MO === "function";
    if (rage || dead) {
      const threshold = Math.round(num("rage-threshold", 3, 2, 20));
      const windowMs = num("rage-window", 1000, 100, 10000);
      const checkMs = 250;
      let mutations = 0;
      let watching = 0;
      const timers = new Set<number>();
      const mo = dead ? new MO((records) => (mutations += records.length)) : undefined;
      const selected = () => {
        try {
          return !!win.getSelection?.()?.toString().trim();
        } catch {
          return false;
        }
      };

      const watch = (el: Element) => {
        const before = { page, href: win.location.href, x: win.scrollX, y: win.scrollY, focus: doc.activeElement, mutations };
        if (watching++ === 0) mo!.observe(doc, { subtree: true, childList: true, attributes: true, characterData: true });
        const id = win.setTimeout(
          safe(() => {
            timers.delete(id);
            try {
              mutations += mo!.takeRecords().length;
            } finally {
              if (--watching === 0) mo!.disconnect();
            }
            sync();
            if (page !== before.page || deadSeen.has(el) || raged.has(el) || selected()) return;
            const focus = doc.activeElement;
            const reacted =
              mutations !== before.mutations ||
              win.location.href !== before.href ||
              win.scrollX !== before.x ||
              win.scrollY !== before.y ||
              (focus !== before.focus && focus !== doc.body);
            if (reacted) return;
            deadSeen.add(el);
            emit(win, "Dead Click", { target: describeElement(el), path: pathname() });
          }),
          checkMs,
        ) as unknown as number;
        timers.add(id);
      };

      listen(
        doc,
        "click",
        (e: MouseEvent) => {
          // detail is 0 for keyboard and script-made clicks: only real pointer clicks signal frustration.
          if (!e.detail) return;
          sync();
          const node = e.target as Node | null;
          const el = (node && node.nodeType === 1 ? (node as Element) : node?.parentElement) ?? null;
          if (!el) return;
          const interactive = el.closest(INTERACTIVE);
          const key = interactive ?? el;

          if (rage) {
            const now = Date.now();
            // A run of clicks on one element: clicking something else in between starts counting again.
            clicks = clicks.filter((c) => now - c.t <= windowMs && c.el === key);
            const here = { t: now, x: e.clientX, y: e.clientY, el: key };
            clicks.push(here);
            if (!raged.has(key) && clicks.filter((c) => Math.hypot(c.x - here.x, c.y - here.y) <= 40).length >= threshold) {
              raged.add(key);
              clicks = [];
              emit(win, "Rage Click", { target: describeElement(key), path: pathname() });
            }
          }

          if (dead && !interactive && el !== doc.body && el !== doc.documentElement && !deadSeen.has(el) && !raged.has(el) && !selected()) {
            watch(el);
          }
        },
        true,
      );
      undo.push(() => {
        timers.forEach((id) => win.clearTimeout(id));
        mo?.disconnect();
      });
    }

    // ---- Section views ----------------------------------------------------------------------------------------------
    if (features.has("views") && typeof win.IntersectionObserver === "function") {
      const threshold = num("view-threshold", 0.5, 0, 1);
      const dwell = num("view-ms", 500, 0, 60000);
      let viewed = new Set<string>();
      const pending = new Map<Element, number>();
      const observed = new Set<Element>();

      const cancel = (el: Element) => {
        const id = pending.get(el);
        if (id !== undefined) win.clearTimeout(id);
        pending.delete(el);
      };
      const io = new win.IntersectionObserver(
        safe((entries: IntersectionObserverEntry[]) => {
          sync();
          for (const entry of entries) {
            const el = entry.target;
            if (!(entry.isIntersecting && entry.intersectionRatio >= threshold)) {
              cancel(el);
              continue;
            }
            const section = (el.getAttribute("data-quiteafew-view") ?? "").trim().slice(0, 80);
            if (!section || viewed.has(section) || pending.has(el)) continue;
            const at = page;
            pending.set(
              el,
              win.setTimeout(
                safe(() => {
                  pending.delete(el);
                  sync();
                  if (page !== at || viewed.has(section)) return;
                  viewed.add(section);
                  emit(win, "Section View", { section, path: pathname() });
                }),
                dwell,
              ) as unknown as number,
            );
          }
        }),
        { threshold },
      );
      const add = (el: Element) => {
        if (observed.has(el)) return;
        observed.add(el);
        io.observe(el);
      };
      const scan = (root: Element | Document) => {
        if (root.nodeType === 1 && (root as Element).matches(VIEW)) add(root as Element);
        root.querySelectorAll(VIEW).forEach(add);
      };
      // A new page: already-visible sections count again, and a fresh observe() reports them.
      onReset.push(() => {
        pending.forEach((id) => win.clearTimeout(id));
        pending.clear();
        viewed = new Set();
        io.disconnect();
        observed.clear();
        scan(doc);
      });
      scan(doc);

      if (typeof win.MutationObserver === "function") {
        const mo = new win.MutationObserver(
          safe((records: MutationRecord[]) => {
            let removed = false;
            for (const r of records) {
              r.addedNodes.forEach((n) => {
                if (n.nodeType === 1) scan(n as Element);
              });
              if (r.removedNodes.length) removed = true;
            }
            if (removed) {
              observed.forEach((el) => {
                if (el.isConnected) return;
                cancel(el);
                io.unobserve(el);
                observed.delete(el);
              });
            }
          }),
        );
        mo.observe(doc, { childList: true, subtree: true });
        undo.push(() => mo.disconnect());
      }
      undo.push(() => {
        pending.forEach((id) => win.clearTimeout(id));
        pending.clear();
        io.disconnect();
      });
    }

    // ---- Single-page-app navigation -----------------------------------------------------------------------------------
    const history = win.history;
    const origPush = history.pushState;
    const patched = function (this: History, ...args: Parameters<History["pushState"]>) {
      const result = origPush.apply(this, args);
      safe(sync)();
      return result;
    };
    history.pushState = patched;
    undo.push(() => {
      if (history.pushState === patched) history.pushState = origPush;
    });
    listen(win, "popstate", sync);
    listen(win, "hashchange", sync);

    const ux: Ux = {
      destroy() {
        undo.splice(0).forEach(safe((f: () => void) => f()));
        if (w.__quiteafewUx === ux) delete w.__quiteafewUx;
      },
    };
    w.__quiteafewUx = ux;
    return ux;
  } catch {
    return;
  }
}
