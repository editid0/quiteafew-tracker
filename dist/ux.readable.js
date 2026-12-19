"use strict";
(() => {
  var INTERACTIVE = 'a[href],button,input,select,textarea,label,summary,[role="button"],[role="link"],[role="tab"],[role="menuitem"],[role="checkbox"],[role="switch"],[role="option"],[contenteditable]:not([contenteditable="false"]),[onclick],[tabindex]:not([tabindex="-1"]),[data-quiteafew-event]';
  var VIEW = "[data-quiteafew-view]";
  var SAFE_NAME = /^[a-z][a-z0-9_-]{0,29}$/i;
  var GENERATED = /\d{3,}|[0-9a-f]{8,}|^(css|sc|jsx|svelte|astro|emotion)-/i;
  var UTILITY = /^-?[a-z]{1,3}-?\d/;
  var MAX_QUEUE = 50;
  function describeElement(el) {
    var _a2, _b, _c, _d, _e;
    try {
      const label = (_a2 = el.getAttribute("data-quiteafew-label")) == null ? void 0 : _a2.trim();
      if (label) return label.slice(0, 80);
      const tag = el.tagName.toLowerCase();
      let out = tag;
      const id = (_b = el.getAttribute("id")) != null ? _b : "";
      if (SAFE_NAME.test(id) && !GENERATED.test(id)) out += "#" + id;
      let classes = 0;
      for (const c of ((_c = el.getAttribute("class")) != null ? _c : "").split(/\s+/)) {
        if (classes >= 2) break;
        if (SAFE_NAME.test(c) && !GENERATED.test(c) && !UTILITY.test(c)) {
          out += "." + c;
          classes++;
        }
      }
      const aria = (_e = (_d = el.getAttribute("aria-label")) == null ? void 0 : _d.trim()) != null ? _e : "";
      if ((tag === "button" || tag === "a" || el.hasAttribute("role")) && aria && aria.length <= 40 && !/[@"\\]|\d{4,}/.test(aria)) {
        const withAria = `${out}[aria-label="${aria}"]`;
        if (withAria.length <= 100) out = withAria;
      }
      return out.slice(0, 100);
    } catch (e) {
      return "unknown";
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
  function initUx(script, win = window) {
    var _a2;
    try {
      if (!script) return;
      const w = win;
      if (w.__quiteafewUx) return w.__quiteafewUx;
      const doc = win.document;
      const attr = (name) => script.getAttribute("data-" + name);
      const num = (name, fallback, min, max) => {
        var _a3;
        const v = parseFloat((_a3 = attr(name)) != null ? _a3 : "");
        return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
      };
      const features = new Set(((_a2 = attr("ux")) != null ? _a2 : "rage dead views").toLowerCase().split(/[\s,]+/));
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
      const pageKey = () => pathname() + (/^#!?\//.test(win.location.hash) ? win.location.hash : "");
      let page = pageKey();
      const onReset = [];
      let raged = /* @__PURE__ */ new WeakSet();
      let deadSeen = /* @__PURE__ */ new WeakSet();
      let clicks = [];
      onReset.push(() => {
        raged = /* @__PURE__ */ new WeakSet();
        deadSeen = /* @__PURE__ */ new WeakSet();
        clicks = [];
      });
      const sync = () => {
        const k = pageKey();
        if (k === page) return;
        page = k;
        onReset.forEach(safe((f) => f()));
      };
      const rage = features.has("rage");
      const MO = win.MutationObserver;
      const dead = features.has("dead") && typeof MO === "function";
      if (rage || dead) {
        const threshold = Math.round(num("rage-threshold", 3, 2, 20));
        const windowMs = num("rage-window", 1e3, 100, 1e4);
        const checkMs = 250;
        let mutations = 0;
        let watching = 0;
        const timers = /* @__PURE__ */ new Set();
        const mo = dead ? new MO((records) => mutations += records.length) : void 0;
        const selected = () => {
          var _a3, _b;
          try {
            return !!((_b = (_a3 = win.getSelection) == null ? void 0 : _a3.call(win)) == null ? void 0 : _b.toString().trim());
          } catch (e) {
            return false;
          }
        };
        const watch = (el) => {
          const before = { page, href: win.location.href, x: win.scrollX, y: win.scrollY, focus: doc.activeElement, mutations };
          if (watching++ === 0) mo.observe(doc, { subtree: true, childList: true, attributes: true, characterData: true });
          const id = win.setTimeout(
            safe(() => {
              timers.delete(id);
              try {
                mutations += mo.takeRecords().length;
              } finally {
                if (--watching === 0) mo.disconnect();
              }
              sync();
              if (page !== before.page || deadSeen.has(el) || raged.has(el) || selected()) return;
              const focus = doc.activeElement;
              const reacted = mutations !== before.mutations || win.location.href !== before.href || win.scrollX !== before.x || win.scrollY !== before.y || focus !== before.focus && focus !== doc.body;
              if (reacted) return;
              deadSeen.add(el);
              emit(win, "Dead Click", { target: describeElement(el), path: pathname() });
            }),
            checkMs
          );
          timers.add(id);
        };
        listen(
          doc,
          "click",
          (e) => {
            var _a3;
            if (!e.detail) return;
            sync();
            const node = e.target;
            const el = (_a3 = node && node.nodeType === 1 ? node : node == null ? void 0 : node.parentElement) != null ? _a3 : null;
            if (!el) return;
            const interactive = el.closest(INTERACTIVE);
            const key = interactive != null ? interactive : el;
            if (rage) {
              const now = Date.now();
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
          true
        );
        undo.push(() => {
          timers.forEach((id) => win.clearTimeout(id));
          mo == null ? void 0 : mo.disconnect();
        });
      }
      if (features.has("views") && typeof win.IntersectionObserver === "function") {
        const threshold = num("view-threshold", 0.5, 0, 1);
        const dwell = num("view-ms", 500, 0, 6e4);
        let viewed = /* @__PURE__ */ new Set();
        const pending = /* @__PURE__ */ new Map();
        const observed = /* @__PURE__ */ new Set();
        const cancel = (el) => {
          const id = pending.get(el);
          if (id !== void 0) win.clearTimeout(id);
          pending.delete(el);
        };
        const io = new win.IntersectionObserver(
          safe((entries) => {
            var _a3;
            sync();
            for (const entry of entries) {
              const el = entry.target;
              if (!(entry.isIntersecting && entry.intersectionRatio >= threshold)) {
                cancel(el);
                continue;
              }
              const section = ((_a3 = el.getAttribute("data-quiteafew-view")) != null ? _a3 : "").trim().slice(0, 80);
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
                  dwell
                )
              );
            }
          }),
          { threshold }
        );
        const add = (el) => {
          if (observed.has(el)) return;
          observed.add(el);
          io.observe(el);
        };
        const scan = (root) => {
          if (root.nodeType === 1 && root.matches(VIEW)) add(root);
          root.querySelectorAll(VIEW).forEach(add);
        };
        onReset.push(() => {
          pending.forEach((id) => win.clearTimeout(id));
          pending.clear();
          viewed = /* @__PURE__ */ new Set();
          io.disconnect();
          observed.clear();
          scan(doc);
        });
        scan(doc);
        if (typeof win.MutationObserver === "function") {
          const mo = new win.MutationObserver(
            safe((records) => {
              let removed = false;
              for (const r of records) {
                r.addedNodes.forEach((n) => {
                  if (n.nodeType === 1) scan(n);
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
            })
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
      const history = win.history;
      const origPush = history.pushState;
      const patched = function(...args) {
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
      const ux = {
        destroy() {
          undo.splice(0).forEach(safe((f) => f()));
          if (w.__quiteafewUx === ux) delete w.__quiteafewUx;
        }
      };
      w.__quiteafewUx = ux;
      return ux;
    } catch (e) {
      return;
    }
  }

  var _a;
  initUx(
    (_a = document.currentScript) != null ? _a : document.querySelector('script[src*="ux.js"]')
  );
})();
