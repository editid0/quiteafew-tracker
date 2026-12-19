"use strict";
(() => {
  var MAX_QUEUE = 50;
  var MAX_QUERY = 80;
  var SETTLE_MS = 300;
  var NAV_WINDOW_MS = 2e3;
  var RESULTS = "[data-quiteafew-search-results]";
  var MARKED = "[data-quiteafew-search]";
  var LIVE = '[data-quiteafew-search="live"]';
  var UNREADABLE = /^(password|hidden|file|checkbox|radio|button|submit|reset|image|range|color)$/;
  var FIELD_GUESSES = ['input[type="search"]', 'input[name="q"]', 'input[name="query"]', 'input[name="search"]', 'input[name="s"]', "input:not([type])", 'input[type="text"]'];
  var EMAIL = /[^\s@<>()[\]"',;:]+@[^\s@<>()[\]"',;:]+\.[^\s@<>()[\]"',;:]+/g;
  var LONG_NUMBER = /\d(?:\)?[ .-]?\d){5,}/g;
  function sanitizeQuery(raw) {
    try {
      if (typeof raw !== "string") return null;
      const q = raw.replace(/\s+/g, " ").trim().toLowerCase().replace(EMAIL, "[email]").replace(LONG_NUMBER, "[number]").replace(/\s+/g, " ").slice(0, MAX_QUERY).trim();
      return q.length < 2 ? null : q;
    } catch (e) {
      return null;
    }
  }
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
  function initSearch(script, win = window) {
    var _a2, _b;
    try {
      if (!script) return;
      const w = win;
      if (w.__quiteafewSearch) return w.__quiteafewSearch;
      const doc = win.document;
      const attr = (name) => script.getAttribute("data-" + name);
      const features = new Set(((_a2 = attr("search")) != null ? _a2 : "forms params").toLowerCase().split(/[\s,]+/));
      const paramNames = ((_b = attr("param")) != null ? _b : "").split(/[\s,]+/).filter(Boolean).slice(0, 10);
      const debounceFor = (el) => {
        var _a3, _b2;
        const v = parseFloat((_b2 = (_a3 = el.getAttribute("data-debounce")) != null ? _a3 : attr("debounce")) != null ? _b2 : "");
        return Number.isFinite(v) ? Math.min(1e4, Math.max(0, v)) : 800;
      };
      const undo = [];
      const safe = (fn) => (...args) => {
        try {
          fn(...args);
        } catch (e) {
        }
      };
      const listen = (target, type, fn, capture = false) => {
        const h = safe(fn);
        target.addEventListener(type, h, capture);
        undo.push(() => target.removeEventListener(type, h, capture));
      };
      const pathname = () => win.location.pathname;
      const timers = /* @__PURE__ */ new Map();
      const later = (ms, fn) => {
        const id = win.setTimeout(
          safe(() => {
            timers.delete(id);
            fn(false);
          }),
          ms
        );
        timers.set(id, fn);
        return id;
      };
      const cancel = (id) => {
        if (id === void 0) return;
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
      const readResults = () => {
        var _a3, _b2;
        try {
          const el = resultsElement();
          if (!el) return;
          const fromAttr = ((_a3 = el.getAttribute("data-quiteafew-search-results")) != null ? _a3 : "").trim();
          const text = fromAttr || ((_b2 = el.textContent) != null ? _b2 : "").trim().replace(/,/g, "");
          return /^\d{1,9}$/.test(text) ? parseInt(text, 10) : void 0;
        } catch (e) {
          return;
        }
      };
      const send = (query, path, results) => {
        emit(win, "Site Search", {
          query,
          path,
          ...results !== void 0 ? { results, zeroResults: results === 0 } : {}
        });
      };
      const record = (raw, settle, final = false) => {
        const query = sanitizeQuery(raw);
        if (!query) return;
        sync();
        if (query === lastQuery) return;
        lastQuery = query;
        lastAt = Date.now();
        const path = pathname();
        if (settle && !final && resultsElement()) {
          later(SETTLE_MS, (last) => send(query, path, last ? void 0 : readResults()));
        } else {
          send(query, path);
        }
      };
      const readable = (el) => {
        var _a3;
        return !!el && el.tagName === "INPUT" && !UNREADABLE.test(((_a3 = el.getAttribute("type")) != null ? _a3 : "text").toLowerCase());
      };
      const fieldOf = (form) => {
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
          (e) => {
            const form = e.target;
            if (!form || form.tagName !== "FORM") return;
            if (!form.matches(MARKED) && !form.querySelector(MARKED)) return;
            const field = fieldOf(form);
            if (field) record(field.value, true);
          },
          true
        );
        const live = /* @__PURE__ */ new WeakMap();
        listen(
          doc,
          "input",
          (e) => {
            var _a3;
            const el = e.target;
            if (!el || !((_a3 = el.matches) == null ? void 0 : _a3.call(el, LIVE)) || !readable(el)) return;
            cancel(live.get(el));
            live.set(
              el,
              later(debounceFor(el), (final) => record(el.value, true, final))
            );
          },
          true
        );
      }
      listen(win, "pagehide", flush);
      const checkParams = () => {
        if (!paramNames.length) return;
        sync();
        const params = new win.URLSearchParams(win.location.search);
        for (const name of paramNames) {
          const value = params.get(name);
          if (value) return record(value, true);
        }
      };
      const history = win.history;
      const origPush = history.pushState;
      const patched = function(...args) {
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
      const api = ((query, results) => {
        try {
          const q = sanitizeQuery(query);
          if (!q) return;
          sync();
          if (q === lastQuery) return;
          lastQuery = q;
          lastAt = Date.now();
          const n = typeof results === "number" && Number.isFinite(results) && results >= 0 ? Math.floor(results) : void 0;
          send(q, pathname(), n);
        } catch (e) {
        }
      });
      api.destroy = () => {
        undo.splice(0).forEach(safe((f) => f()));
        [...timers.keys()].forEach(cancel);
        if (w.__quiteafewSearch === api) delete w.__quiteafewSearch;
        if (w.quiteafewSearch === api) delete w.quiteafewSearch;
      };
      w.__quiteafewSearch = api;
      w.quiteafewSearch = api;
      return api;
    } catch (e) {
      return;
    }
  }

  var _a;
  initSearch(
    (_a = document.currentScript) != null ? _a : document.querySelector('script[src*="search.js"]')
  );
})();
