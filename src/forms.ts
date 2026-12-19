/**
 * Quite a Few anonymous form funnel (opt-in companion to script.js, loaded as forms.js).
 *
 * Three aggregate signals, each sent as an ordinary custom event through `window.quiteafew(name, { props })`, so every
 * rule of the main script applies unchanged: consent mode, Global Privacy Control, opt-out, Do Not Track, excluded paths,
 * automated-browser filtering. If forms.js loads first it queues onto the same `quiteafew.q` the pre-load stub uses.
 *
 *   data-forms="start steps abandon" (default: all three; list only the ones you want)
 *
 *   start    "Form Start"   props.form, props.path                              first focus or input in a form
 *   steps    "Form Step"    props.form, props.step, props.path                  the visitor reached an element marked
 *                                                                              data-quiteafew-step="name" inside a form (focus
 *                                                                              in it, or it came into view after the start)
 *   abandon  "Form Abandon" props.form, props.lastField, props.fieldsTouched,   a started form that was never submitted, when
 *                           props.path                                          the page is hidden or left, or the app navigates
 *
 * Privacy: input values, placeholders and free text are never read, only which field was touched. `form` and `lastField`
 * are developer-chosen names (data-quiteafew-form / data-quiteafew-field, or a safe id / name), never anything typed. No
 * cookies or identifiers. Forms inside data-quiteafew-ignore and search forms (role="search") are skipped. Each signal is
 * sent at most once per form (or step) per page; single-page-app navigations start the count again. Nothing here ever
 * throws into the host page.
 */

type Props = Record<string, string | number | boolean>;
type Win = Window & typeof globalThis;
type Track = ((name: string, options?: { props?: Props }) => void) & { pageview?: unknown; q?: unknown[] };

export type Forms = { destroy: () => void };

/** Ids and names that read as names, not generated values (UUIDs, hashes, counters). Rails-style "user[email]" is fine. */
const SAFE_NAME = /^[a-z][\w.[\]-]{0,59}$/i;
const GENERATED = /\d{3,}|[0-9a-f]{8,}|^(css|sc|jsx|svelte|astro|emotion)-/i;
/** Email-like or number-heavy strings are never sent as a name. */
const PRIVATE = /@|\d{7,}/;
/** What counts as a field: the controls a visitor fills in (not buttons, hidden inputs or file pickers). */
const FIELD = "input,select,textarea";
const NOT_FIELD_TYPE = /^(button|submit|reset|image|hidden|file)$/i;
const STEP = "[data-quiteafew-step]";
const MAX_QUEUE = 50;

const safeName = (s: string | null | undefined): s is string => !!s && SAFE_NAME.test(s) && !GENERATED.test(s);

/**
 * A short, safe name for a form, for the `form` prop: data-quiteafew-form / data-quiteafew-label, otherwise a safe id, a
 * safe name, the path of its action (never the query string), or "form" (at most 80 characters). Built from attributes
 * only: nothing typed into the form can end up in it.
 */
export function describeForm(form: Element, base = "https://localhost/"): string {
  try {
    for (const name of ["data-quiteafew-form", "data-quiteafew-label"]) {
      const v = form.getAttribute(name)?.trim();
      if (v) return v.slice(0, 80);
    }
    const id = form.getAttribute("id");
    if (safeName(id)) return id.slice(0, 80);
    const name = form.getAttribute("name");
    if (safeName(name)) return name.slice(0, 80);
    const action = form.getAttribute("action")?.trim();
    if (action) {
      const u = new URL(action, base);
      if ((u.protocol === "http:" || u.protocol === "https:") && u.pathname !== "/" && !PRIVATE.test(u.pathname)) return u.pathname.slice(0, 80);
    }
    return "form";
  } catch {
    return "form";
  }
}

/**
 * A short, safe name for a field, for the `lastField` prop: data-quiteafew-field / data-quiteafew-label, otherwise its
 * name, a safe id, or its type ("email", "select", "textarea"). The value, placeholder and text content are never read.
 */
export function describeField(field: Element): string {
  try {
    for (const name of ["data-quiteafew-field", "data-quiteafew-label"]) {
      const v = field.getAttribute(name)?.trim();
      if (v) return v.slice(0, 80);
    }
    const name = field.getAttribute("name");
    if (safeName(name)) return name.slice(0, 80);
    const id = field.getAttribute("id");
    if (safeName(id)) return id.slice(0, 80);
    return (field.getAttribute("type") || field.tagName).toLowerCase().slice(0, 80);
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

export function initForms(script: HTMLScriptElement | null, win: Win = window): Forms | undefined {
  try {
    if (!script) return;
    const w = win as unknown as { quiteafewForms?: Forms };
    if (w.quiteafewForms) return w.quiteafewForms;
    const doc = win.document;
    const attr = (name: string) => script.getAttribute("data-" + name);
    const features = new Set((attr("forms") ?? "start steps abandon").toLowerCase().split(/[\s,]+/));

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
      target.addEventListener(type, h, { capture, passive: true });
      undo.push(() => target.removeEventListener(type, h, capture));
    };
    const pathname = () => win.location.pathname;

    // Per-page state of every form the visitor touched. A page is the path (plus a "#/route" fragment for hash routers).
    type State = { name: string; path: string; submitted: boolean; abandoned: boolean; last: string; touched: Set<Element>; steps: Set<string> };
    let forms = new WeakMap<Element, State>();
    let active = new Set<Element>();

    /** Reports every started form that was neither submitted nor reported yet, under the path it was started on. */
    const flush = () => {
      active.forEach((el) => {
        const s = forms.get(el);
        if (!s || s.submitted || s.abandoned) return;
        s.abandoned = true;
        if (features.has("abandon")) emit(win, "Form Abandon", { form: s.name, lastField: s.last, fieldsTouched: s.touched.size, path: s.path });
      });
    };

    const pageKey = () => pathname() + (/^#!?\//.test(win.location.hash) ? win.location.hash : "");
    let page = pageKey();
    /** Starts the per-page state again if the page changed (also checked lazily, so replaceState is covered). */
    const sync = () => {
      const k = pageKey();
      if (k === page) return;
      page = k;
      flush();
      forms = new WeakMap();
      active = new Set();
    };

    const elementOf = (node: EventTarget | null): Element | null => {
      const n = node as Node | null;
      return (n && n.nodeType === 1 ? (n as Element) : n?.parentElement) ?? null;
    };
    /** The form a control belongs to, unless forms.js should leave it alone. */
    const trackedForm = (el: Element): HTMLFormElement | undefined => {
      const form = (el as HTMLInputElement).form ?? el.closest("form");
      if (!form || form.getAttribute("role") === "search") return;
      if (form.closest("[data-quiteafew-ignore]") || el.closest("[data-quiteafew-ignore]")) return;
      return form;
    };
    const stateOf = (form: Element): State => {
      let s = forms.get(form);
      if (!s) {
        s = { name: describeForm(form, win.location.href), path: pathname(), submitted: false, abandoned: false, last: "", touched: new Set(), steps: new Set() };
        forms.set(form, s);
        active.add(form);
        if (features.has("start")) emit(win, "Form Start", { form: s.name, path: s.path });
      }
      return s;
    };
    const reachStep = (form: Element, s: State, stepEl: Element | null) => {
      if (!features.has("steps") || !stepEl || !form.contains(stepEl)) return;
      const step = (stepEl.getAttribute("data-quiteafew-step") ?? "").trim().slice(0, 60);
      if (!step || s.steps.has(step)) return;
      s.steps.add(step);
      emit(win, "Form Step", { form: s.name, step, path: s.path });
    };

    // ---- Start, steps and last field -------------------------------------------------------------------------------------
    const touch = (e: Event) => {
      const el = elementOf(e.target);
      if (!el || !el.matches(FIELD) || NOT_FIELD_TYPE.test(el.getAttribute("type") ?? "")) return;
      sync();
      const form = trackedForm(el);
      if (!form) return;
      const s = stateOf(form);
      s.last = describeField(el);
      s.touched.add(el);
      reachStep(form, s, el.closest(STEP));
    };
    listen(doc, "focusin", touch, true);
    listen(doc, "input", touch, true);

    // A step that comes into view after the visitor started the form (a wizard moving on) counts as reached.
    if (features.has("steps") && typeof win.IntersectionObserver === "function") {
      const io = new win.IntersectionObserver(
        safe((entries: IntersectionObserverEntry[]) => {
          sync();
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const form = entry.target.closest("form");
            const s = form && forms.get(form);
            if (form && s && !s.submitted) reachStep(form, s, entry.target);
          }
        }),
      );
      const scan = (root: Element | Document) => {
        if (root.nodeType === 1 && (root as Element).matches(STEP)) io.observe(root as Element);
        root.querySelectorAll(STEP).forEach((el) => io.observe(el));
      };
      scan(doc);
      if (typeof win.MutationObserver === "function") {
        const mo = new win.MutationObserver(
          safe((records: MutationRecord[]) => {
            for (const r of records)
              r.addedNodes.forEach((n) => {
                if (n.nodeType === 1) scan(n as Element);
              });
          }),
        );
        mo.observe(doc, { childList: true, subtree: true });
        undo.push(() => mo.disconnect());
      }
      undo.push(() => io.disconnect());
    }

    // ---- Submit and abandon ------------------------------------------------------------------------------------------------
    listen(
      doc,
      "submit",
      (e: Event) => {
        sync();
        const el = elementOf(e.target);
        const s = el && forms.get(el);
        if (s) s.submitted = true;
      },
      true,
    );
    listen(win, "pagehide", () => {
      sync();
      flush();
    });
    listen(doc, "visibilitychange", () => {
      if (doc.visibilityState !== "hidden") return;
      sync();
      flush();
    });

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

    const forms_: Forms = {
      destroy() {
        undo.splice(0).forEach(safe((f: () => void) => f()));
        if (w.quiteafewForms === forms_) delete w.quiteafewForms;
      },
    };
    w.quiteafewForms = forms_;
    return forms_;
  } catch {
    return;
  }
}
