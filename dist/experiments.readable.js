"use strict";
(() => {
  var CONTAINER = "[data-quiteafew-exp]";
  var VARIANT = "[data-quiteafew-variant]";
  var PREFIX = "quiteafew_exp_";
  var VIEWED_PREFIX = "quiteafew_expv_";
  var PARAM_PREFIX = "qaf_exp_";
  var MAX_QUEUE = 50;
  var NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/i;
  var cleanVariant = (v) => typeof v === "string" ? v.trim().slice(0, 40) : "";
  function parseVariants(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    for (const item of list) {
      const name = cleanVariant(typeof item === "object" && item ? item.name : item);
      if (!name || out.some((o) => o.name === name)) continue;
      const w = typeof item === "object" && item ? Number(item.weight) : NaN;
      out.push({ name, weight: Number.isFinite(w) && w >= 0 ? w : 1 });
    }
    return out;
  }
  function pick(variants) {
    const total = variants.reduce((s, v) => s + v.weight, 0);
    if (total <= 0) return variants[Math.floor(Math.random() * variants.length)].name;
    let r = Math.random() * total;
    for (const v of variants) {
      if (v.weight <= 0) continue;
      if (r < v.weight) return v.name;
      r -= v.weight;
    }
    return variants.filter((v) => v.weight > 0).pop().name;
  }
  function emit(win, name, options) {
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
      t(name, options);
    } catch (e) {
    }
  }
  function initExperiments(script, win = window) {
    try {
      if (!script) return;
      const w = win;
      if (w.__quiteafewExperiments) return w.__quiteafewExperiments;
      const doc = win.document;
      const preview = script.getAttribute("data-preview") === "true";
      const undo = [];
      const safe = (fn) => (...args) => {
        try {
          fn(...args);
        } catch (e) {
        }
      };
      const mem = /* @__PURE__ */ new Map();
      const store = () => {
        var _a2;
        try {
          return (_a2 = win.sessionStorage) != null ? _a2 : null;
        } catch (e) {
          return null;
        }
      };
      const read = (key) => {
        var _a2, _b;
        try {
          const v = (_a2 = store()) == null ? void 0 : _a2.getItem(key);
          if (typeof v === "string") return v;
        } catch (e) {
        }
        return (_b = mem.get(key)) != null ? _b : null;
      };
      const write = (key, value) => {
        var _a2;
        mem.set(key, value);
        try {
          (_a2 = store()) == null ? void 0 : _a2.setItem(key, value);
        } catch (e) {
        }
      };
      const storedKeys = () => {
        const keys = new Set(mem.keys());
        try {
          const s = store();
          for (let i = 0; s && i < s.length; i++) {
            const k = s.key(i);
            if (k) keys.add(k);
          }
        } catch (e) {
        }
        return [...keys];
      };
      const forced = /* @__PURE__ */ new Map();
      const viewed = /* @__PURE__ */ new Set();
      const pathname = () => win.location.pathname;
      const variant = (name, specs) => {
        try {
          const variants = parseVariants(specs);
          if (!variants.length) return "";
          const fallback = variants[0].name;
          if (typeof name !== "string" || !NAME.test(name)) return fallback;
          const known = (v2) => !!v2 && variants.some((x) => x.name === v2);
          if (preview) {
            try {
              const q = cleanVariant(new win.URLSearchParams(win.location.search).get(PARAM_PREFIX + name));
              if (known(q)) forced.set(name, q);
            } catch (e) {
            }
            const f = forced.get(name);
            if (known(f)) return f;
          }
          let v = read(PREFIX + name);
          if (!known(v)) {
            v = pick(variants);
            write(PREFIX + name, v);
          }
          const seen = name + "\0" + v;
          if (!viewed.has(seen) && read(VIEWED_PREFIX + name) !== v) {
            viewed.add(seen);
            write(VIEWED_PREFIX + name, v);
            emit(win, "Experiment View", { props: { experiment: name, variant: v, path: pathname() } });
          }
          return v;
        } catch (e) {
          return "";
        }
      };
      const active = () => {
        const out = {};
        try {
          for (const key of storedKeys()) {
            if (!key.startsWith(PREFIX)) continue;
            const name = key.slice(PREFIX.length);
            const v = read(key);
            if (NAME.test(name) && v) out[name] = v;
          }
          forced.forEach((v, name) => out[name] = v);
        } catch (e) {
        }
        return out;
      };
      const track = (eventName, options) => {
        try {
          if (typeof eventName !== "string" || !eventName.trim()) return;
          const props = {};
          const assigned = active();
          for (const name of Object.keys(assigned)) props["exp_" + name] = assigned[name];
          Object.assign(props, options == null ? void 0 : options.props);
          const out = { props };
          if (options == null ? void 0 : options.revenue) out.revenue = options.revenue;
          emit(win, eventName, out);
        } catch (e) {
        }
      };
      const apply = (container) => {
        var _a2;
        const name = ((_a2 = container.getAttribute("data-quiteafew-exp")) != null ? _a2 : "").trim();
        if (!name) return;
        const els = Array.from(container.querySelectorAll(VARIANT));
        const specs = [];
        const names = els.map((el) => cleanVariant(el.getAttribute("data-quiteafew-variant")));
        els.forEach((el, i) => {
          var _a3;
          const weight = parseFloat((_a3 = el.getAttribute("data-quiteafew-weight")) != null ? _a3 : "");
          if (names[i]) specs.push(Number.isFinite(weight) ? { name: names[i], weight } : names[i]);
        });
        const chosen = variant(name, specs);
        if (!chosen) return;
        els.forEach((el, i) => {
          el.hidden = names[i] !== chosen;
        });
        if (container.getAttribute("data-quiteafew-active-variant") !== chosen) {
          container.setAttribute("data-quiteafew-active-variant", chosen);
        }
      };
      const scan = (root) => {
        const found = /* @__PURE__ */ new Set();
        if (root.nodeType === 1) {
          const el = root;
          if (el.matches(CONTAINER)) found.add(el);
          const parent = el.closest(CONTAINER);
          if (parent) found.add(parent);
        }
        root.querySelectorAll(CONTAINER).forEach((c) => found.add(c));
        found.forEach(safe(apply));
      };
      scan(doc);
      if (typeof win.MutationObserver === "function") {
        const mo = new win.MutationObserver(
          safe((records) => {
            for (const r of records) {
              r.addedNodes.forEach((n) => {
                if (n.nodeType === 1) scan(n);
              });
            }
          })
        );
        mo.observe(doc, { childList: true, subtree: true });
        undo.push(() => mo.disconnect());
      }
      const rescan = safe(() => scan(doc));
      const history = win.history;
      const origPush = history.pushState;
      const patched = function(...args) {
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
      const api = {
        variant,
        active,
        track,
        destroy() {
          undo.splice(0).forEach(safe((f) => f()));
          if (w.__quiteafewExperiments === api) delete w.__quiteafewExperiments;
          if (w.quiteafewExp === api) delete w.quiteafewExp;
        }
      };
      w.__quiteafewExperiments = api;
      w.quiteafewExp = api;
      return api;
    } catch (e) {
      return;
    }
  }

  var _a;
  initExperiments(
    (_a = document.currentScript) != null ? _a : document.querySelector('script[src*="experiments.js"]')
  );
})();
