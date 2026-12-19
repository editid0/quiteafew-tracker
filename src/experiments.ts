/**
 * Quite a Few lightweight A/B experiments (opt-in companion to script.js, loaded as experiments.js).
 *
 * Cookieless and identifier-free: a visitor's variant lives in `sessionStorage` (key `quiteafew_exp_<name>`) and is gone
 * when the tab closes; if sessionStorage is blocked an in-memory map is used instead. There is no persistent visitor id,
 * no cookie and nothing is shared across sessions. Events go through `window.quiteafew(name, { props })`, so every rule of
 * the main script applies unchanged (consent mode, Global Privacy Control, opt-out, Do Not Track, excluded paths). If
 * experiments.js loads first it queues onto the same `quiteafew.q` the pre-load stub uses.
 *
 *   data-preview="true"   allow `?qaf_exp_<name>=<variant>` in the URL to force a variant, for QA (off by default so
 *                         production visitors can't be pushed into a variant by a link). A forced variant is kept in
 *                         memory only, is never stored in sessionStorage and never sends "Experiment View".
 *
 * Declarative HTML: a container `[data-quiteafew-exp="hero"]` whose descendants `[data-quiteafew-variant="a"]`,
 * `[data-quiteafew-variant="b"]` define the variants (optionally `data-quiteafew-weight="70"` on a variant element).
 * One variant is picked (or restored), matching elements get `hidden = false`, the others `hidden = true`, and the
 * container gets `data-quiteafew-active-variant="<variant>"`. Containers are processed on load, on single-page-app
 * navigation and when new ones are added to the DOM.
 *
 * Events:
 *   "Experiment View"  props.experiment, props.variant, props.path   once per (experiment, variant) per session
 *
 * JavaScript API, `window.quiteafewExp`:
 *   variant(name, variants)  the assigned variant; variants is ["a", "b"] or [{ name: "a", weight: 70 }, ...]
 *   active()                 { [experiment]: variant } for the experiments assigned in this session
 *   track(event, options?)   a custom event with every active assignment merged in as props.exp_<name>
 *   destroy()
 *
 * Nothing here ever throws into the host page.
 */

type Props = Record<string, string | number | boolean>;
type Win = Window & typeof globalThis;
type Options = { props?: Props; revenue?: { amount: number | string; currency: string } };
type Track = ((name: string, options?: Options) => void) & { pageview?: unknown; q?: unknown[] };
export type VariantSpec = string | { name: string; weight?: number };

export type Experiments = {
  variant: (name: string, variants: VariantSpec[]) => string;
  active: () => Record<string, string>;
  track: (eventName: string, options?: Options) => void;
  destroy: () => void;
};

const CONTAINER = "[data-quiteafew-exp]";
const VARIANT = "[data-quiteafew-variant]";
const PREFIX = "quiteafew_exp_";
const VIEWED_PREFIX = "quiteafew_expv_";
const PARAM_PREFIX = "qaf_exp_";
const MAX_QUEUE = 50;
/** Experiment names become prop keys (`exp_<name>`): plain, short, no free text. */
const NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/i;

const cleanVariant = (v: unknown): string => (typeof v === "string" ? v.trim().slice(0, 40) : "");

/** Normalises the variants argument: trimmed, de-duplicated names with positive finite weights (default 1). */
function parseVariants(list: unknown): { name: string; weight: number }[] {
  const out: { name: string; weight: number }[] = [];
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    const name = cleanVariant(typeof item === "object" && item ? (item as { name?: unknown }).name : item);
    if (!name || out.some((o) => o.name === name)) continue;
    const w = typeof item === "object" && item ? Number((item as { weight?: unknown }).weight) : NaN;
    out.push({ name, weight: Number.isFinite(w) && w >= 0 ? w : 1 });
  }
  return out;
}

/** Weighted random pick; falls back to uniform when no weight is positive. */
function pick(variants: { name: string; weight: number }[]): string {
  const total = variants.reduce((s, v) => s + v.weight, 0);
  if (total <= 0) return variants[Math.floor(Math.random() * variants.length)]!.name;
  let r = Math.random() * total;
  for (const v of variants) {
    if (v.weight <= 0) continue;
    if (r < v.weight) return v.name;
    r -= v.weight;
  }
  return variants.filter((v) => v.weight > 0).pop()!.name;
}

/** Sends through the main script, or queues like its pre-load stub when it hasn't loaded yet. Never throws. */
function emit(win: Win, name: string, options: Options) {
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
    t(name, options);
  } catch {
    /* tracking must never break the page */
  }
}

export function initExperiments(script: HTMLScriptElement | null, win: Win = window): Experiments | undefined {
  try {
    if (!script) return;
    const w = win as unknown as { __quiteafewExperiments?: Experiments; quiteafewExp?: Experiments };
    if (w.__quiteafewExperiments) return w.__quiteafewExperiments;
    const doc = win.document;
    const preview = script.getAttribute("data-preview") === "true";

    const undo: (() => void)[] = [];
    const safe =
      <A extends unknown[]>(fn: (...args: A) => void) =>
      (...args: A) => {
        try {
          fn(...args);
        } catch {
          /* ignore */
        }
      };

    // ---- Session storage, with an in-memory fallback ----------------------------------------------------------------
    // `mem` mirrors everything written, so a blocked or full sessionStorage only loses persistence across reloads.
    const mem = new Map<string, string>();
    const store = () => {
      try {
        return win.sessionStorage ?? null;
      } catch {
        return null;
      }
    };
    const read = (key: string): string | null => {
      try {
        const v = store()?.getItem(key);
        if (typeof v === "string") return v;
      } catch {
        /* fall through to memory */
      }
      return mem.get(key) ?? null;
    };
    const write = (key: string, value: string) => {
      mem.set(key, value);
      try {
        store()?.setItem(key, value);
      } catch {
        /* blocked or full: memory still works */
      }
    };
    const storedKeys = (): string[] => {
      const keys = new Set(mem.keys());
      try {
        const s = store();
        for (let i = 0; s && i < s.length; i++) {
          const k = s.key(i);
          if (k) keys.add(k);
        }
      } catch {
        /* ignore */
      }
      return [...keys];
    };

    /** Variants forced through the URL in preview mode: memory only. */
    const forced = new Map<string, string>();
    const viewed = new Set<string>();

    const pathname = () => win.location.pathname;

    const variant = (name: string, specs: VariantSpec[]): string => {
      try {
        const variants = parseVariants(specs);
        if (!variants.length) return "";
        const fallback = variants[0]!.name;
        if (typeof name !== "string" || !NAME.test(name)) return fallback;
        const known = (v: string | null | undefined): v is string => !!v && variants.some((x) => x.name === v);

        if (preview) {
          try {
            const q = cleanVariant(new win.URLSearchParams(win.location.search).get(PARAM_PREFIX + name));
            if (known(q)) forced.set(name, q);
          } catch {
            /* ignore a malformed query string */
          }
          const f = forced.get(name);
          if (known(f)) return f;
        }

        let v: string | null = read(PREFIX + name);
        if (!known(v)) {
          v = pick(variants);
          write(PREFIX + name, v);
        }

        const seen = name + "\u0000" + v;
        if (!viewed.has(seen) && read(VIEWED_PREFIX + name) !== v) {
          viewed.add(seen);
          write(VIEWED_PREFIX + name, v);
          emit(win, "Experiment View", { props: { experiment: name, variant: v, path: pathname() } });
        }
        return v;
      } catch {
        return "";
      }
    };

    const active = (): Record<string, string> => {
      const out: Record<string, string> = {};
      try {
        for (const key of storedKeys()) {
          if (!key.startsWith(PREFIX)) continue;
          const name = key.slice(PREFIX.length);
          const v = read(key);
          if (NAME.test(name) && v) out[name] = v;
        }
        forced.forEach((v, name) => (out[name] = v));
      } catch {
        /* ignore */
      }
      return out;
    };

    const track = (eventName: string, options?: Options) => {
      try {
        if (typeof eventName !== "string" || !eventName.trim()) return;
        const props: Props = {};
        const assigned = active();
        for (const name of Object.keys(assigned)) props["exp_" + name] = assigned[name]!;
        // Props given explicitly win over the automatic ones.
        Object.assign(props, options?.props);
        const out: Options = { props };
        if (options?.revenue) out.revenue = options.revenue;
        emit(win, eventName, out);
      } catch {
        /* ignore */
      }
    };

    // ---- Declarative containers ---------------------------------------------------------------------------------------
    const apply = (container: Element) => {
      const name = (container.getAttribute("data-quiteafew-exp") ?? "").trim();
      if (!name) return;
      const els = Array.from(container.querySelectorAll(VARIANT));
      const specs: VariantSpec[] = [];
      const names = els.map((el) => cleanVariant(el.getAttribute("data-quiteafew-variant")));
      els.forEach((el, i) => {
        const weight = parseFloat(el.getAttribute("data-quiteafew-weight") ?? "");
        if (names[i]) specs.push(Number.isFinite(weight) ? { name: names[i]!, weight } : names[i]!);
      });
      const chosen = variant(name, specs);
      if (!chosen) return;
      els.forEach((el, i) => {
        (el as HTMLElement).hidden = names[i] !== chosen;
      });
      if (container.getAttribute("data-quiteafew-active-variant") !== chosen) {
        container.setAttribute("data-quiteafew-active-variant", chosen);
      }
    };
    const scan = (root: Element | Document) => {
      const found = new Set<Element>();
      if (root.nodeType === 1) {
        const el = root as Element;
        if (el.matches(CONTAINER)) found.add(el);
        const parent = el.closest(CONTAINER);
        if (parent) found.add(parent);
      }
      root.querySelectorAll(CONTAINER).forEach((c) => found.add(c));
      found.forEach(safe(apply));
    };
    scan(doc);

    if (typeof win.MutationObserver === "function") {
      // childList only: our own hidden/attribute writes never retrigger a scan.
      const mo = new win.MutationObserver(
        safe((records: MutationRecord[]) => {
          for (const r of records) {
            r.addedNodes.forEach((n) => {
              if (n.nodeType === 1) scan(n as Element);
            });
          }
        }),
      );
      mo.observe(doc, { childList: true, subtree: true });
      undo.push(() => mo.disconnect());
    }

    // ---- Single-page-app navigation -----------------------------------------------------------------------------------
    const rescan = safe(() => scan(doc));
    const history = win.history;
    const origPush = history.pushState;
    const patched = function (this: History, ...args: Parameters<History["pushState"]>) {
      const result = origPush.apply(this, args);
      rescan();
      return result;
    };
    history.pushState = patched;
    undo.push(() => {
      if (history.pushState === patched) history.pushState = origPush;
    });
    for (const type of ["popstate", "hashchange"]) {
      win.addEventListener(type, rescan);
      undo.push(() => win.removeEventListener(type, rescan));
    }

    const api: Experiments = {
      variant,
      active,
      track,
      destroy() {
        undo.splice(0).forEach(safe((f: () => void) => f()));
        if (w.__quiteafewExperiments === api) delete w.__quiteafewExperiments;
        if (w.quiteafewExp === api) delete w.quiteafewExp;
      },
    };
    w.__quiteafewExperiments = api;
    w.quiteafewExp = api;
    return api;
  } catch {
    return;
  }
}
