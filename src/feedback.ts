/**
 * Quite a Few page feedback (feedback.js): an optional companion to script.js that asks "Was this page helpful?".
 *
 *   <script defer src="https://stats.example.com/feedback.js"></script>
 *   <div data-quiteafew-feedback></div>   (optional: where to show it; without one it floats in a corner)
 *
 * A vote is sent as an ordinary custom event through window.quiteafew, so every rule of script.js applies unchanged
 * (consent mode, Global Privacy Control, opt-out, excluded paths):
 *
 *   "Page Feedback"  props.vote ("yes" or "no"), props.path, and props.tag when a "No" came with a reason
 *
 * If feedback.js loads first, the vote waits on the same quiteafew.q queue script.js's pre-load stub uses (at most 50).
 *
 * Votes are structured: Yes, No, and for No one of the site's own preset reasons (data-tags, comma-separated;
 * data-tags="" asks for none). There is no free-text box, so nothing a visitor types can end up in the stats. The vote
 * is remembered in sessionStorage (quiteafew_feedback_<path>) so a reload doesn't ask again; no cookies, no identifiers.
 * Single-page-app navigations (pushState, popstate) ask again on the new page. It never throws into the page and does
 * nothing the second time it's included.
 *
 * Placement: inside the first [data-quiteafew-feedback] element on the page; otherwise a small floating card in a
 * corner (data-position "bottom-right" or "bottom-left"), unless data-floating="false". The floating card has a close
 * button that hides it for the rest of the visit, and stays away on pages already answered. banner.js also sits
 * bottom-right by default, so pick the other corner for one of them if both are on the page.
 *
 * Options: data-question, data-yes-label, data-no-label, data-tags, data-tags-question, data-skip-label, data-thanks,
 * data-floating, data-position, data-theme ("auto", "light", "dark"), data-unstyled="true" (plain elements in the
 * page with data-quiteafew-part attributes and no styles, for strict CSPs).
 */

type Props = Record<string, string>;
type Win = Window & typeof globalThis;
type Track = ((name: string, options?: { props?: Props }) => void) & { pageview?: unknown; q?: unknown[] };

export type FeedbackController = {
  /** Removes everything feedback.js added to the page. */
  destroy: () => void;
};

const GLOBAL = "quiteafewFeedback";
const EVENT = "Page Feedback";
const VOTE_KEY = "quiteafew_feedback_";
const CLOSED_KEY = "quiteafew_feedback_closed";
const TARGET = "[data-quiteafew-feedback]";
const MAX_QUEUE = 50;
const MAX_TAGS = 8;
const MAX_TAG_LENGTH = 40;

const TEXT = {
  question: "Was this page helpful?",
  yes: "Yes",
  no: "No",
  tags: "Outdated,Missing detail,Hard to follow",
  tagsQuestion: "What was the problem?",
  skip: "Skip",
  thanks: "Thanks for the feedback.",
  close: "Close",
};

const LIGHT = "--bg:#fff;--fg:#1c1f1e;--mu:#525a56;--bd:#d6dad8;--ac:#14795a;--on:#fff;--sh:0 8px 24px rgba(0,0,0,.12)";
const DARK = "--bg:#1b1e1d;--fg:#eceeed;--mu:#aeb4b1;--bd:#3a403d;--ac:#41a983;--on:#0e1a14;--sh:0 8px 24px rgba(0,0,0,.5)";
// Colours from docs/brand.md (the same tokens as banner.js); text and buttons are ≥ 4.5:1 in both themes.
const CSS = `:host{all:initial;display:block}
.root{${LIGHT};font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--fg)}
@media (prefers-color-scheme:dark){.root:not([data-theme=light]){${DARK}}}
.root[data-theme=dark]{${DARK}}
*{box-sizing:border-box}
[hidden]{display:none!important}
.card{position:relative;background:var(--bg);color:var(--fg);border:1px solid var(--bd);border-radius:12px;padding:12px 16px}
[data-mode=floating] .card{position:fixed;z-index:2147482000;bottom:16px;right:16px;width:max-content;max-width:calc(100vw - 32px);box-shadow:var(--sh);padding-right:40px}
[data-mode=floating][data-position=bottom-left] .card{right:auto;left:16px}
.ask,.tags{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.question,.tags-question{margin:0;font-weight:500}
.actions{display:flex;flex-wrap:wrap;gap:8px}
button{font:inherit;font-weight:500;color:var(--fg);background:transparent;border:1px solid var(--bd);border-radius:8px;padding:4px 12px;cursor:pointer}
button:hover{background:color-mix(in srgb,var(--fg) 6%,transparent)}
button:focus-visible,.thanks:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.thanks{margin:0;color:var(--mu)}
.thanks:focus{outline:none}
.close{position:absolute;top:8px;right:8px;border:0;border-radius:6px;padding:0 6px;line-height:20px;font-size:16px;color:var(--mu)}
@media (prefers-reduced-motion:no-preference){[data-mode=floating] .card{animation:qa-in .18s ease-out}}
@keyframes qa-in{from{opacity:0;transform:translateY(8px)}}`;

/** Sends through script.js, or queues like its pre-load stub when it hasn't loaded yet. Never throws. */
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

/** The site's preset reasons: trimmed, deduplicated, at most 8 of at most 40 characters each. */
export function parseTags(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const tag = part.trim().slice(0, MAX_TAG_LENGTH);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

export function initFeedback(script: HTMLScriptElement | null, win: Win = window): FeedbackController | undefined {
  try {
    if (!script) return;
    const existing = (win as unknown as Record<string, FeedbackController | undefined>)[GLOBAL];
    if (existing) return existing;
    return create(script, win);
  } catch (err) {
    try {
      win.console?.warn?.("[quiteafew] feedback not shown:", err);
    } catch {
      /* nothing to report to */
    }
  }
}

function create(script: HTMLScriptElement, win: Win): FeedbackController {
  const doc = win.document;
  const attr = (name: string) => script.getAttribute("data-" + name);
  const text = (name: string, fallback: string) => attr(name) || fallback;
  const unstyled = attr("unstyled") === "true";
  const theme = /^(light|dark)$/.test(attr("theme") || "") ? attr("theme")! : "auto";
  const position = attr("position") === "bottom-left" ? "bottom-left" : "bottom-right";
  const floatingAllowed = attr("floating") !== "false";
  const tagsAttr = attr("tags");
  const tags = parseTags(tagsAttr === null ? TEXT.tags : tagsAttr);
  const question = text("question", TEXT.question);
  const path = () => win.location.pathname;

  /** Event handlers must never throw into the page. */
  const safe =
    <A extends unknown[]>(fn: (...args: A) => void) =>
    (...args: A) => {
      try {
        fn(...args);
      } catch (err) {
        win.console?.warn?.("[quiteafew] feedback:", err);
      }
    };

  // sessionStorage, with an in-memory copy so votes made on this page load still count if storage is unavailable.
  const memory = new Map<string, string>();
  const get = (key: string): string | null => {
    if (memory.has(key)) return memory.get(key)!;
    try {
      return win.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const put = (key: string, value: string) => {
    memory.set(key, value);
    try {
      win.sessionStorage.setItem(key, value);
    } catch {
      /* storage unavailable: remembered until the page is reloaded */
    }
  };

  // Elements: one tree, in a shadow root (styled) or straight in the page (unstyled).
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, part: string, content?: string, parent?: Node): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag);
    e.setAttribute("data-quiteafew-part", part);
    if (!unstyled) e.className = part;
    if (content) e.textContent = content;
    parent?.appendChild(e);
    return e;
  };
  const button = (part: string, label: string, parent: Node, onClick: () => void) => {
    const b = el("button", part, label, parent);
    b.type = "button";
    b.addEventListener("click", safe(onClick));
    return b;
  };

  const host = doc.createElement("div");
  host.setAttribute("data-quiteafew-feedback-widget", "");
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
    root = el("div", "root", undefined, shadow);
  }
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-position", position);

  const card = el("section", "card", undefined, root);
  card.setAttribute("aria-label", question);
  const closeBtn = button("close", "×", card, () => {
    closed = true;
    put(CLOSED_KEY, "true");
    render();
  });
  closeBtn.setAttribute("aria-label", TEXT.close);

  const ask = el("div", "ask", undefined, card);
  el("p", "question", question, ask);
  // Groups are named with aria-label rather than ids, which could clash with the page's own in unstyled mode.
  const askActions = el("div", "actions", undefined, ask);
  askActions.setAttribute("role", "group");
  askActions.setAttribute("aria-label", question);
  button("yes", text("yes-label", TEXT.yes), askActions, () => vote("yes"));
  button("no", text("no-label", TEXT.no), askActions, () => {
    if (!tags.length) return vote("no");
    state = "tags";
    render();
    focus(firstTag);
  });

  const tagsBox = el("div", "tags", undefined, card);
  const tagsQuestion = text("tags-question", TEXT.tagsQuestion);
  el("p", "tags-question", tagsQuestion, tagsBox);
  const tagActions = el("div", "actions", undefined, tagsBox);
  tagActions.setAttribute("role", "group");
  tagActions.setAttribute("aria-label", tagsQuestion);
  let firstTag: HTMLButtonElement | undefined;
  for (const tag of tags) {
    const b = button("tag", tag, tagActions, () => vote("no", tag));
    b.setAttribute("data-tag", tag);
    firstTag = firstTag || b;
  }
  button("skip", text("skip-label", TEXT.skip), tagActions, () => vote("no"));

  // Always in the tree so screen readers announce the thanks when it's filled in.
  const thanks = el("p", "thanks", undefined, card);
  thanks.setAttribute("role", "status");
  thanks.tabIndex = -1;

  // State
  type State = "ask" | "tags" | "done";
  let state: State = "ask";
  let page = path();
  let answeredBefore = false; // answered on an earlier load of this page: the floating card stays away
  let closed = get(CLOSED_KEY) === "true";
  let mode: "inline" | "floating" | "none" = "none";

  function focus(target?: HTMLElement) {
    try {
      target?.focus();
    } catch {
      /* not focusable */
    }
  }

  function render() {
    ask.hidden = state !== "ask";
    tagsBox.hidden = state !== "tags";
    thanks.textContent = state === "done" ? text("thanks", TEXT.thanks) : "";
    closeBtn.hidden = mode !== "floating";
    card.hidden = mode === "floating" && (closed || answeredBefore);
  }

  /** Inside the first [data-quiteafew-feedback], else floating (if allowed), else nowhere. Idempotent. */
  function place() {
    const target = doc.querySelector(TARGET);
    const parent = target ? target : floatingAllowed ? doc.body : null;
    const next = target ? "inline" : parent ? "floating" : "none";
    if (!parent) host.remove();
    else if (host.parentNode !== parent) parent.appendChild(host);
    if (next !== mode) {
      mode = next;
      root.setAttribute("data-mode", mode);
      render();
    }
  }

  /** Starts again for the current page: asks, unless this page was already answered in this visit. */
  function reset() {
    page = path();
    const prior = get(VOTE_KEY + page);
    answeredBefore = prior === "yes" || prior === "no";
    state = answeredBefore ? "done" : "ask";
    place();
    render();
  }

  function vote(v: "yes" | "no", tag?: string) {
    if (state === "done") return;
    const p = path();
    const props: Props = { vote: v, path: p };
    if (tag) props.tag = tag;
    emit(win, EVENT, props);
    put(VOTE_KEY + p, v);
    state = "done";
    render();
    focus(thanks);
  }

  // Single-page-app navigation: ask again on a new page.
  const sync = safe(() => {
    if (path() !== page) reset();
  });
  const history = win.history;
  const origPush = history.pushState;
  const patched = function (this: History, ...args: Parameters<History["pushState"]>) {
    const result = origPush.apply(this, args);
    sync();
    return result;
  };
  history.pushState = patched;
  win.addEventListener("popstate", sync);

  // Frameworks render the new page's [data-quiteafew-feedback] after navigating, and may remove the old one (with
  // the widget in it): follow the target around.
  let mo: MutationObserver | undefined;
  const mount = safe(() => {
    reset();
    if (typeof win.MutationObserver === "function" && !mo) {
      mo = new win.MutationObserver(safe(place));
      mo.observe(doc.documentElement, { childList: true, subtree: true });
    }
  });
  const waiting = doc.readyState === "loading" || !doc.body;
  if (waiting) doc.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();

  const controller: FeedbackController = {
    destroy: safe(() => {
      mo?.disconnect();
      doc.removeEventListener("DOMContentLoaded", mount);
      win.removeEventListener("popstate", sync);
      if (history.pushState === patched) history.pushState = origPush;
      host.remove();
      if ((win as unknown as Record<string, unknown>)[GLOBAL] === controller) delete (win as unknown as Record<string, unknown>)[GLOBAL];
    }),
  };
  (win as unknown as Record<string, unknown>)[GLOBAL] = controller;
  return controller;
}
