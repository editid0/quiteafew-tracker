"use strict";
(() => {
  var GLOBAL = "quiteafewBadge";
  var TARGET = "[data-quiteafew-badge]";
  var DEFAULT_APP = "https://quiteafew.com";
  var MIN_REFRESH_S = 30;
  var LABELS = {
    visitors: ["visitor", "visitors"],
    pageviews: ["view", "views"],
    live: ["reading now", "reading now"]
  };
  var LIGHT = "--bg:#fff;--fg:#1c1f1e;--mu:#525a56;--bd:#d6dad8;--ac:#14795a;--sh:0 8px 24px rgba(0,0,0,.12)";
  var DARK = "--bg:#1b1e1d;--fg:#eceeed;--mu:#aeb4b1;--bd:#3a403d;--ac:#41a983;--sh:0 8px 24px rgba(0,0,0,.5)";
  var CSS = `:host{all:initial;display:inline-block;vertical-align:middle}
.root{${LIGHT};font:12px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--fg)}
@media (prefers-color-scheme:dark){.root:not([data-theme=light]){${DARK}}}
.root[data-theme=dark]{${DARK}}
*{box-sizing:border-box}
[hidden]{display:none!important}
.badge{display:inline-flex;align-items:baseline;gap:4px;background:var(--bg);color:var(--fg);border:1px solid var(--bd);border-radius:999px;padding:2px 10px;text-decoration:none;white-space:nowrap}
a.badge{cursor:pointer}
a.badge:hover{border-color:var(--ac)}
a.badge:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.value{font-weight:600;font-variant-numeric:lining-nums tabular-nums}
.label{color:var(--mu)}
[data-metric=live] .value::before{content:"";display:inline-block;width:6px;height:6px;margin-right:6px;border-radius:999px;background:var(--ac);vertical-align:middle}
[data-mode=floating] .badge{position:fixed;z-index:2147482000;bottom:16px;right:16px;box-shadow:var(--sh)}
[data-mode=floating][data-position=bottom-left] .badge{right:auto;left:16px}`;
  function formatCount(n, compact = false) {
    const v = Math.max(0, Math.round(n));
    if (!compact || v < 1e3) return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const units = ["k", "M", "B"];
    for (let i = 0; i < units.length; i++) {
      const scaled = v / 1e3 ** (i + 1);
      const shown = Math.round(scaled * 10) / 10 >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10;
      if (shown < 1e3 || i === units.length - 1) return String(shown) + units[i];
    }
    return String(v);
  }
  function initBadge(script, win = window) {
    var _a2, _b;
    try {
      if (!script) return;
      const existing = win[GLOBAL];
      if (existing) return existing;
      return create(script, win);
    } catch (err) {
      try {
        (_b = (_a2 = win.console) == null ? void 0 : _a2.warn) == null ? void 0 : _b.call(_a2, "[quiteafew] badge not shown:", err);
      } catch (e) {
      }
    }
  }
  var isMetric = (m) => m === "visitors" || m === "pageviews" || m === "live";
  function create(script, win) {
    const doc = win.document;
    const attr = (name) => script.getAttribute("data-" + name);
    const unstyled = attr("unstyled") === "true";
    const theme = /^(light|dark)$/.test(attr("theme") || "") ? attr("theme") : "auto";
    const position = attr("position") === "bottom-left" ? "bottom-left" : "bottom-right";
    const metric = isMetric(attr("metric")) ? attr("metric") : "visitors";
    const compact = attr("compact") === "true";
    const floating = attr("floating") === "true";
    const httpUrl = (value) => {
      try {
        if (!value) return "";
        const u = new URL(value, win.location.href);
        return /^https?:$/.test(u.protocol) ? u.href : "";
      } catch (e) {
        return "";
      }
    };
    const link = httpUrl(attr("link"));
    const statsUrl = () => {
      let base = "";
      if (attr("api")) base = httpUrl(attr("api"));
      else {
        const token = (attr("token") || "").trim();
        const app = httpUrl(attr("app") || DEFAULT_APP);
        if (token && app) base = new URL("api/share/" + encodeURIComponent(token) + "/stats", app.replace(/\/*$/, "/")).href;
      }
      if (!base) return "";
      const u = new URL(base);
      u.searchParams.set("period", (attr("period") || "").trim() || "30d");
      if (attr("page") === "true") u.searchParams.set("path", win.location.pathname);
      return u.href;
    };
    const safe = (fn) => (...args) => {
      var _a2, _b;
      try {
        fn(...args);
      } catch (err) {
        (_b = (_a2 = win.console) == null ? void 0 : _a2.warn) == null ? void 0 : _b.call(_a2, "[quiteafew] badge:", err);
      }
    };
    const mounted = /* @__PURE__ */ new Map();
    const el = (tag, part, parent) => {
      const e = doc.createElement(tag);
      e.setAttribute("data-quiteafew-part", part);
      if (!unstyled) e.className = part;
      parent.appendChild(e);
      return e;
    };
    function mount(target) {
      var _a2;
      const host = doc.createElement("span");
      host.setAttribute("data-quiteafew-badge-widget", "");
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
        root = el("span", "root", shadow);
      }
      const own = (_a2 = target == null ? void 0 : target.getAttribute("data-metric")) != null ? _a2 : null;
      const m = isMetric(own) ? own : metric;
      root.setAttribute("data-theme", theme);
      root.setAttribute("data-mode", target ? "inline" : "floating");
      root.setAttribute("data-position", position);
      root.setAttribute("data-metric", m);
      const badge = link ? el("a", "badge", root) : el("span", "badge", root);
      if (link) badge.href = link;
      badge.hidden = true;
      const value = el("span", "value", badge);
      badge.appendChild(doc.createTextNode(" "));
      const label = el("span", "label", badge);
      (target || doc.body).appendChild(host);
      const entry = { host, badge, value, label, metric: m, customLabel: (target == null ? void 0 : target.getAttribute("data-label")) || attr("label") };
      mounted.set(target, entry);
      return entry;
    }
    function scan() {
      mounted.forEach((m, target) => {
        if (target && !target.isConnected) {
          m.host.remove();
          mounted.delete(target);
        }
      });
      const targets = Array.prototype.slice.call(doc.querySelectorAll(TARGET));
      for (const t of targets) if (!mounted.has(t)) mount(t);
      const float = mounted.get(null);
      if (targets.length && float) {
        float.host.remove();
        mounted.delete(null);
      } else if (!targets.length && floating && !float && doc.body) mount(null);
    }
    function show(stats) {
      mounted.forEach((m) => {
        const n = stats ? stats[m.metric] : void 0;
        if (typeof n !== "number" || !Number.isFinite(n) || n < 0) {
          m.badge.hidden = true;
          return;
        }
        m.value.textContent = formatCount(n, compact);
        m.label.textContent = m.customLabel || LABELS[m.metric][Math.round(n) === 1 ? 0 : 1];
        m.badge.hidden = false;
      });
    }
    let seq = 0;
    let destroyed = false;
    function load() {
      scan();
      if (!mounted.size) return;
      const url = statsUrl();
      if (!url || typeof win.fetch !== "function") return show(null);
      const id = ++seq;
      const done = safe((data) => {
        if (destroyed || id !== seq) return;
        show(data && typeof data === "object" ? data : null);
      });
      try {
        win.fetch(url, { credentials: "omit", headers: { accept: "application/json" } }).then((res) => res.ok ? res.json() : null).then(done, () => done(null));
      } catch (e) {
        done(null);
      }
    }
    const refreshS = parseFloat(attr("refresh") || "");
    const usesLive = () => metric === "live" || Array.from(mounted.values()).some((m) => m.metric === "live");
    let timer;
    const stop = () => {
      if (timer !== void 0) win.clearInterval(timer);
      timer = void 0;
    };
    const start = () => {
      stop();
      if (!Number.isFinite(refreshS) || refreshS <= 0 || !usesLive() || doc.visibilityState === "hidden") return;
      timer = win.setInterval(safe(load), Math.max(MIN_REFRESH_S, refreshS) * 1e3);
    };
    const onVisibility = safe(() => {
      if (doc.visibilityState === "hidden") return stop();
      if (timer === void 0 && Number.isFinite(refreshS) && refreshS > 0 && usesLive()) {
        load();
        start();
      }
    });
    doc.addEventListener("visibilitychange", onVisibility);
    const begin = safe(() => {
      if (destroyed) return;
      load();
      start();
    });
    if (doc.readyState === "loading" || !doc.body) doc.addEventListener("DOMContentLoaded", begin, { once: true });
    else begin();
    const controller = {
      refresh: safe(() => {
        if (destroyed) return;
        load();
        start();
      }),
      destroy: safe(() => {
        destroyed = true;
        stop();
        doc.removeEventListener("visibilitychange", onVisibility);
        doc.removeEventListener("DOMContentLoaded", begin);
        mounted.forEach((m) => m.host.remove());
        mounted.clear();
        if (win[GLOBAL] === controller) delete win[GLOBAL];
      })
    };
    win[GLOBAL] = controller;
    return controller;
  }

  var _a;
  initBadge(
    (_a = document.currentScript) != null ? _a : document.querySelector('script[src*="badge.js"]')
  );
})();
