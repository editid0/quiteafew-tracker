"use strict";
(() => {
  var SAFE_NAME = /^[a-z][\w.[\]-]{0,59}$/i;
  var GENERATED = /\d{3,}|[0-9a-f]{8,}|^(css|sc|jsx|svelte|astro|emotion)-/i;
  var PRIVATE = /@|\d{7,}/;
  var FIELD = "input,select,textarea";
  var NOT_FIELD_TYPE = /^(button|submit|reset|image|hidden|file)$/i;
  var STEP = "[data-quiteafew-step]";
  var MAX_QUEUE = 50;
  var safeName = (s) => !!s && SAFE_NAME.test(s) && !GENERATED.test(s);
  function describeForm(form, base = "https://localhost/") {
    var _a2, _b;
    try {
      for (const name2 of ["data-quiteafew-form", "data-quiteafew-label"]) {
        const v = (_a2 = form.getAttribute(name2)) == null ? void 0 : _a2.trim();
        if (v) return v.slice(0, 80);
      }
      const id = form.getAttribute("id");
      if (safeName(id)) return id.slice(0, 80);
      const name = form.getAttribute("name");
      if (safeName(name)) return name.slice(0, 80);
      const action = (_b = form.getAttribute("action")) == null ? void 0 : _b.trim();
      if (action) {
        const u = new URL(action, base);
        if ((u.protocol === "http:" || u.protocol === "https:") && u.pathname !== "/" && !PRIVATE.test(u.pathname)) return u.pathname.slice(0, 80);
      }
      return "form";
    } catch (e) {
      return "form";
    }
  }
  function describeField(field) {
    var _a2;
    try {
      for (const name2 of ["data-quiteafew-field", "data-quiteafew-label"]) {
        const v = (_a2 = field.getAttribute(name2)) == null ? void 0 : _a2.trim();
        if (v) return v.slice(0, 80);
      }
      const name = field.getAttribute("name");
      if (safeName(name)) return name.slice(0, 80);
      const id = field.getAttribute("id");
      if (safeName(id)) return id.slice(0, 80);
      return (field.getAttribute("type") || field.tagName).toLowerCase().slice(0, 80);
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
  function initForms(script, win = window) {
    var _a2;
    try {
      if (!script) return;
      const w = win;
      if (w.quiteafewForms) return w.quiteafewForms;
      const doc = win.document;
      const attr = (name) => script.getAttribute("data-" + name);
      const features = new Set(((_a2 = attr("forms")) != null ? _a2 : "start steps abandon").toLowerCase().split(/[\s,]+/));
      const undo = [];
      const safe = (fn) => (...args) => {
        try {
          fn(...args);
        } catch (e) {
        }
      };
      const listen = (target, type, fn, capture = false) => {
        const h = safe(fn);
        target.addEventListener(type, h, { capture, passive: true });
        undo.push(() => target.removeEventListener(type, h, capture));
      };
      const pathname = () => win.location.pathname;
      let forms = /* @__PURE__ */ new WeakMap();
      let active = /* @__PURE__ */ new Set();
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
      const sync = () => {
        const k = pageKey();
        if (k === page) return;
        page = k;
        flush();
        forms = /* @__PURE__ */ new WeakMap();
        active = /* @__PURE__ */ new Set();
      };
      const elementOf = (node) => {
        var _a3;
        const n = node;
        return (_a3 = n && n.nodeType === 1 ? n : n == null ? void 0 : n.parentElement) != null ? _a3 : null;
      };
      const trackedForm = (el) => {
        var _a3;
        const form = (_a3 = el.form) != null ? _a3 : el.closest("form");
        if (!form || form.getAttribute("role") === "search") return;
        if (form.closest("[data-quiteafew-ignore]") || el.closest("[data-quiteafew-ignore]")) return;
        return form;
      };
      const stateOf = (form) => {
        let s = forms.get(form);
        if (!s) {
          s = { name: describeForm(form, win.location.href), path: pathname(), submitted: false, abandoned: false, last: "", touched: /* @__PURE__ */ new Set(), steps: /* @__PURE__ */ new Set() };
          forms.set(form, s);
          active.add(form);
          if (features.has("start")) emit(win, "Form Start", { form: s.name, path: s.path });
        }
        return s;
      };
      const reachStep = (form, s, stepEl) => {
        var _a3;
        if (!features.has("steps") || !stepEl || !form.contains(stepEl)) return;
        const step = ((_a3 = stepEl.getAttribute("data-quiteafew-step")) != null ? _a3 : "").trim().slice(0, 60);
        if (!step || s.steps.has(step)) return;
        s.steps.add(step);
        emit(win, "Form Step", { form: s.name, step, path: s.path });
      };
      const touch = (e) => {
        var _a3;
        const el = elementOf(e.target);
        if (!el || !el.matches(FIELD) || NOT_FIELD_TYPE.test((_a3 = el.getAttribute("type")) != null ? _a3 : "")) return;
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
      if (features.has("steps") && typeof win.IntersectionObserver === "function") {
        const io = new win.IntersectionObserver(
          safe((entries) => {
            sync();
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              const form = entry.target.closest("form");
              const s = form && forms.get(form);
              if (form && s && !s.submitted) reachStep(form, s, entry.target);
            }
          })
        );
        const scan = (root) => {
          if (root.nodeType === 1 && root.matches(STEP)) io.observe(root);
          root.querySelectorAll(STEP).forEach((el) => io.observe(el));
        };
        scan(doc);
        if (typeof win.MutationObserver === "function") {
          const mo = new win.MutationObserver(
            safe((records) => {
              for (const r of records)
                r.addedNodes.forEach((n) => {
                  if (n.nodeType === 1) scan(n);
                });
            })
          );
          mo.observe(doc, { childList: true, subtree: true });
          undo.push(() => mo.disconnect());
        }
        undo.push(() => io.disconnect());
      }
      listen(
        doc,
        "submit",
        (e) => {
          sync();
          const el = elementOf(e.target);
          const s = el && forms.get(el);
          if (s) s.submitted = true;
        },
        true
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
      const forms_ = {
        destroy() {
          undo.splice(0).forEach(safe((f) => f()));
          if (w.quiteafewForms === forms_) delete w.quiteafewForms;
        }
      };
      w.quiteafewForms = forms_;
      return forms_;
    } catch (e) {
      return;
    }
  }

  var _a;
  initForms(
    (_a = document.currentScript) != null ? _a : document.querySelector('script[src*="forms.js"]')
  );
})();
