"use strict";
(() => {
  var GLOBAL = "quiteafewFeedback";
  var EVENT = "Page Feedback";
  var VOTE_KEY = "quiteafew_feedback_";
  var CLOSED_KEY = "quiteafew_feedback_closed";
  var TARGET = "[data-quiteafew-feedback]";
  var MAX_QUEUE = 50;
  var MAX_TAGS = 8;
  var MAX_TAG_LENGTH = 40;
  var TEXT = {
    question: "Was this page helpful?",
    yes: "Yes",
    no: "No",
    tags: "Outdated,Missing detail,Hard to follow",
    tagsQuestion: "What was the problem?",
    skip: "Skip",
    thanks: "Thanks for the feedback.",
    close: "Close"
  };
  var LIGHT = "--bg:#fff;--fg:#1c1f1e;--mu:#525a56;--bd:#d6dad8;--ac:#14795a;--on:#fff;--sh:0 8px 24px rgba(0,0,0,.12)";
  var DARK = "--bg:#1b1e1d;--fg:#eceeed;--mu:#aeb4b1;--bd:#3a403d;--ac:#41a983;--on:#0e1a14;--sh:0 8px 24px rgba(0,0,0,.5)";
  var CSS = `:host{all:initial;display:block}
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
  function emit(win, name, props) {
    var _a2, _b;
    try {
      const w = win;
      let t = w.quiteafew;
      if (typeof t !== "function") {
        const stub = function() {
          (stub.q = stub.q || []).push(arguments);
        };
        t = w.quiteafew = stub;
      }
      if (typeof t.pageview !== "function" && ((_b = (_a2 = t.q) == null ? void 0 : _a2.length) != null ? _b : 0) >= MAX_QUEUE) return;
      t(name, { props });
    } catch (e) {
    }
  }
  function parseTags(raw) {
    const out = [];
    for (const part of raw.split(",")) {
      const tag = part.trim().slice(0, MAX_TAG_LENGTH);
      if (tag && !out.includes(tag)) out.push(tag);
      if (out.length >= MAX_TAGS) break;
    }
    return out;
  }
  function initFeedback(script, win = window) {
    var _a2, _b;
    try {
      if (!script) return;
      const existing = win[GLOBAL];
      if (existing) return existing;
      return create(script, win);
    } catch (err) {
      try {
        (_b = (_a2 = win.console) == null ? void 0 : _a2.warn) == null ? void 0 : _b.call(_a2, "[quiteafew] feedback not shown:", err);
      } catch (e) {
      }
    }
  }
  function create(script, win) {
    const doc = win.document;
    const attr = (name) => script.getAttribute("data-" + name);
    const text = (name, fallback) => attr(name) || fallback;
    const unstyled = attr("unstyled") === "true";
    const theme = /^(light|dark)$/.test(attr("theme") || "") ? attr("theme") : "auto";
    const position = attr("position") === "bottom-left" ? "bottom-left" : "bottom-right";
    const floatingAllowed = attr("floating") !== "false";
    const tagsAttr = attr("tags");
    const tags = parseTags(tagsAttr === null ? TEXT.tags : tagsAttr);
    const question = text("question", TEXT.question);
    const path = () => win.location.pathname;
    const safe = (fn) => (...args) => {
      var _a2, _b;
      try {
        fn(...args);
      } catch (err) {
        (_b = (_a2 = win.console) == null ? void 0 : _a2.warn) == null ? void 0 : _b.call(_a2, "[quiteafew] feedback:", err);
      }
    };
    const memory = /* @__PURE__ */ new Map();
    const get = (key) => {
      if (memory.has(key)) return memory.get(key);
      try {
        return win.sessionStorage.getItem(key);
      } catch (e) {
        return null;
      }
    };
    const put = (key, value) => {
      memory.set(key, value);
      try {
        win.sessionStorage.setItem(key, value);
      } catch (e) {
      }
    };
    const el = (tag, part, content, parent) => {
      const e = doc.createElement(tag);
      e.setAttribute("data-quiteafew-part", part);
      if (!unstyled) e.className = part;
      if (content) e.textContent = content;
      parent == null ? void 0 : parent.appendChild(e);
      return e;
    };
    const button = (part, label, parent, onClick) => {
      const b = el("button", part, label, parent);
      b.type = "button";
      b.addEventListener("click", safe(onClick));
      return b;
    };
    const host = doc.createElement("div");
    host.setAttribute("data-quiteafew-feedback-widget", "");
    let root = host;
    if (!unstyled) {
      const shadow = host.attachShadow({ mode: "open" });
      let adopted = false;
      try {
        const sheet = new win.CSSStyleSheet();
        sheet.replaceSync(CSS);
        shadow.adoptedStyleSheets = [sheet];
        adopted = true;
      } catch (e) {
      }
      if (!adopted) {
        const style = doc.createElement("style");
        if (script.nonce) style.nonce = script.nonce;
        style.textContent = CSS;
        shadow.appendChild(style);
      }
      root = el("div", "root", void 0, shadow);
    }
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-position", position);
    const card = el("section", "card", void 0, root);
    card.setAttribute("aria-label", question);
    const closeBtn = button("close", "\xD7", card, () => {
      closed = true;
      put(CLOSED_KEY, "true");
      render();
    });
    closeBtn.setAttribute("aria-label", TEXT.close);
    const ask = el("div", "ask", void 0, card);
    el("p", "question", question, ask);
    const askActions = el("div", "actions", void 0, ask);
    askActions.setAttribute("role", "group");
    askActions.setAttribute("aria-label", question);
    button("yes", text("yes-label", TEXT.yes), askActions, () => vote("yes"));
    button("no", text("no-label", TEXT.no), askActions, () => {
      if (!tags.length) return vote("no");
      state = "tags";
      render();
      focus(firstTag);
    });
    const tagsBox = el("div", "tags", void 0, card);
    const tagsQuestion = text("tags-question", TEXT.tagsQuestion);
    el("p", "tags-question", tagsQuestion, tagsBox);
    const tagActions = el("div", "actions", void 0, tagsBox);
    tagActions.setAttribute("role", "group");
    tagActions.setAttribute("aria-label", tagsQuestion);
    let firstTag;
    for (const tag of tags) {
      const b = button("tag", tag, tagActions, () => vote("no", tag));
      b.setAttribute("data-tag", tag);
      firstTag = firstTag || b;
    }
    button("skip", text("skip-label", TEXT.skip), tagActions, () => vote("no"));
    const thanks = el("p", "thanks", void 0, card);
    thanks.setAttribute("role", "status");
    thanks.tabIndex = -1;
    let state = "ask";
    let page = path();
    let answeredBefore = false;
    let closed = get(CLOSED_KEY) === "true";
    let mode = "none";
    function focus(target) {
      try {
        target == null ? void 0 : target.focus();
      } catch (e) {
      }
    }
    function render() {
      ask.hidden = state !== "ask";
      tagsBox.hidden = state !== "tags";
      thanks.textContent = state === "done" ? text("thanks", TEXT.thanks) : "";
      closeBtn.hidden = mode !== "floating";
      card.hidden = mode === "floating" && (closed || answeredBefore);
    }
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
    function reset() {
      page = path();
      const prior = get(VOTE_KEY + page);
      answeredBefore = prior === "yes" || prior === "no";
      state = answeredBefore ? "done" : "ask";
      place();
      render();
    }
    function vote(v, tag) {
      if (state === "done") return;
      const p = path();
      const props = { vote: v, path: p };
      if (tag) props.tag = tag;
      emit(win, EVENT, props);
      put(VOTE_KEY + p, v);
      state = "done";
      render();
      focus(thanks);
    }
    const sync = safe(() => {
      if (path() !== page) reset();
    });
    const history = win.history;
    const origPush = history.pushState;
    const patched = function(...args) {
      const result = origPush.apply(this, args);
      sync();
      return result;
    };
    history.pushState = patched;
    win.addEventListener("popstate", sync);
    let mo;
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
    const controller = {
      destroy: safe(() => {
        mo == null ? void 0 : mo.disconnect();
        doc.removeEventListener("DOMContentLoaded", mount);
        win.removeEventListener("popstate", sync);
        if (history.pushState === patched) history.pushState = origPush;
        host.remove();
        if (win[GLOBAL] === controller) delete win[GLOBAL];
      })
    };
    win[GLOBAL] = controller;
    return controller;
  }

  var _a;
  initFeedback(
    (_a = document.currentScript) != null ? _a : document.querySelector('script[src*="feedback.js"]')
  );
})();
