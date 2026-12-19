"use strict";
(() => {
  var SAFE_NAME = /^[a-z][a-z0-9_-]{0,29}$/i;
  var GENERATED = /\d{3,}|[0-9a-f]{8,}|^(css|sc|jsx|svelte|astro|emotion)-/i;
  var UTILITY = /^-?[a-z]{1,3}-?\d/;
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

  var MAX_QUEUE = 50;
  var QUARTILES = [25, 50, 75, 100];
  var YOUTUBE_HOST = /(^|\.)youtube(-nocookie)?\.com$/;
  var VIMEO_HOST = "player.vimeo.com";
  var PRIVATE = /@|\d{7,}/;
  var COPY_BUTTON = 'button,[role="button"],input[type="button"],input[type="submit"],a';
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
  var elementOf = (node) => {
    var _a2;
    return (_a2 = node && node.nodeType === 1 ? node : node == null ? void 0 : node.parentElement) != null ? _a2 : null;
  };
  function addressName(raw, base) {
    try {
      if (!raw) return "";
      const u = new URL(raw, base);
      if (u.protocol !== "http:" && u.protocol !== "https:") return "";
      const out = u.origin + u.pathname;
      return PRIVATE.test(out) ? "" : out.slice(0, 100);
    } catch (e) {
      return "";
    }
  }
  function describeMedia(el, base = "https://localhost/") {
    var _a2, _b, _c;
    try {
      for (const name of ["data-quiteafew-media", "data-quiteafew-label"]) {
        const v = (_a2 = el.getAttribute(name)) == null ? void 0 : _a2.trim();
        if (v) return v.slice(0, 100);
      }
      for (const name of ["title", "aria-label"]) {
        const v = (_b = el.getAttribute(name)) == null ? void 0 : _b.replace(/\s+/g, " ").trim();
        if (v && !PRIVATE.test(v)) return v.slice(0, 100);
      }
      const src = el.currentSrc || el.getAttribute("src") || ((_c = el.querySelector("source[src]")) == null ? void 0 : _c.getAttribute("src"));
      return addressName(src, base) || el.tagName.toLowerCase();
    } catch (e) {
      return "unknown";
    }
  }
  function describeEmbed(frame, kind, base, fallbackId) {
    var _a2, _b;
    try {
      if (frame) {
        for (const name of ["data-quiteafew-media", "data-quiteafew-label"]) {
          const v = (_a2 = frame.getAttribute(name)) == null ? void 0 : _a2.trim();
          if (v) return v.slice(0, 100);
        }
        const src = frame.getAttribute("src");
        if (src) {
          const parts = new URL(src, base).pathname.split("/").filter(Boolean);
          const id = parts[parts.length - 1];
          if (id && /^[\w-]{1,40}$/.test(id) && !/^(embed|video|v|player)$/.test(id)) return id;
        }
      }
      if (typeof fallbackId === "string" && /^[\w-]{1,40}$/.test(fallbackId)) return fallbackId;
      const title = (_b = frame == null ? void 0 : frame.getAttribute("title")) == null ? void 0 : _b.replace(/\s+/g, " ").trim();
      if (title && !PRIVATE.test(title)) return title.slice(0, 100);
    } catch (e) {
    }
    return kind;
  }
  function initMedia(script, win = window) {
    var _a2, _b;
    try {
      if (!script) return;
      const w = win;
      if (w.quiteafewMedia) return w.quiteafewMedia;
      const doc = win.document;
      const attr = (name) => script.getAttribute("data-" + name);
      const features = new Set(((_a2 = attr("media")) != null ? _a2 : "video audio embeds copy read").toLowerCase().split(/[\s,]+/));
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
      const base = () => win.location.href;
      const pageKey = () => pathname() + (/^#!?\//.test(win.location.hash) ? win.location.hash : "");
      let page = pageKey();
      const onReset = [];
      const sync = () => {
        const k = pageKey();
        if (k === page) return;
        page = k;
        onReset.forEach(safe((f) => f()));
      };
      const wantVideo = features.has("video");
      const wantAudio = features.has("audio");
      if (wantVideo || wantAudio) {
        let played = /* @__PURE__ */ new WeakSet();
        let reached = /* @__PURE__ */ new WeakMap();
        onReset.push(() => {
          played = /* @__PURE__ */ new WeakSet();
          reached = /* @__PURE__ */ new WeakMap();
        });
        const mediaOf = (e) => {
          var _a3;
          const el = e.target;
          const tag = (_a3 = el == null ? void 0 : el.tagName) == null ? void 0 : _a3.toLowerCase();
          if (!el || tag !== "video" && tag !== "audio") return;
          if ((tag === "video" ? !wantVideo : !wantAudio) || el.closest("[data-quiteafew-ignore]")) return;
          if (el.hasAttribute("autoplay") && !el.hasAttribute("controls")) return;
          return { el, kind: tag };
        };
        const progress = (e, ended) => {
          var _a3;
          const m = mediaOf(e);
          if (!m) return;
          sync();
          let percent = 100;
          if (!ended) {
            const d = m.el.duration;
            if (!Number.isFinite(d) || d <= 0) return;
            percent = m.el.currentTime / d * 100;
          }
          let quartile = 0;
          for (const q of QUARTILES) if (percent >= q) quartile = q;
          if (quartile <= ((_a3 = reached.get(m.el)) != null ? _a3 : 0)) return;
          reached.set(m.el, quartile);
          emit(win, "Media Progress", { kind: m.kind, media: describeMedia(m.el, base()), percent: quartile, path: pathname() });
        };
        listen(
          doc,
          "play",
          (e) => {
            const m = mediaOf(e);
            if (!m) return;
            sync();
            if (played.has(m.el)) return;
            played.add(m.el);
            emit(win, "Media Play", { kind: m.kind, media: describeMedia(m.el, base()), path: pathname() });
          },
          true
        );
        listen(doc, "timeupdate", (e) => progress(e, false), true);
        listen(doc, "ended", (e) => progress(e, true), true);
      }
      if (features.has("embeds")) {
        let embedPlayed = /* @__PURE__ */ new WeakSet();
        let embedEnded = /* @__PURE__ */ new WeakSet();
        let anonymous = {};
        onReset.push(() => {
          embedPlayed = /* @__PURE__ */ new WeakSet();
          embedEnded = /* @__PURE__ */ new WeakSet();
          anonymous = {};
        });
        listen(win, "message", (e) => {
          var _a3, _b2, _c, _d;
          let host = "";
          try {
            host = new URL(e.origin).hostname;
          } catch (e2) {
            return;
          }
          const kind = YOUTUBE_HOST.test(host) ? "youtube" : host === VIMEO_HOST ? "vimeo" : "";
          if (!kind) return;
          let data = e.data;
          if (typeof data === "string") {
            if (data.charAt(0) !== "{") return;
            data = JSON.parse(data);
          }
          if (!data || typeof data !== "object") return;
          const d = data;
          let state;
          if (kind === "youtube") {
            const info = d.info;
            const s = d.event === "onStateChange" ? info : d.event === "infoDelivery" ? info == null ? void 0 : info.playerState : void 0;
            state = s === 1 ? "play" : s === 0 ? "end" : void 0;
          } else {
            state = d.event === "play" ? "play" : d.event === "finish" ? "end" : void 0;
          }
          if (!state) return;
          sync();
          let frame;
          for (const f of Array.from(doc.querySelectorAll("iframe"))) {
            if (f.contentWindow && f.contentWindow === e.source) frame = f;
          }
          if (frame == null ? void 0 : frame.closest("[data-quiteafew-ignore]")) return;
          const key = (_b2 = frame != null ? frame : e.source) != null ? _b2 : (_a3 = anonymous[kind]) != null ? _a3 : anonymous[kind] = {};
          const videoId = (_d = (_c = d.info) == null ? void 0 : _c.videoData) == null ? void 0 : _d.video_id;
          const media2 = describeEmbed(frame, kind, base(), videoId);
          if (state === "play") {
            if (embedPlayed.has(key)) return;
            embedPlayed.add(key);
            emit(win, "Media Play", { kind, media: media2, path: pathname() });
          } else {
            if (embedEnded.has(key)) return;
            embedEnded.add(key);
            emit(win, "Media Progress", { kind, media: media2, percent: 100, path: pathname() });
          }
        });
      }
      if (features.has("copy")) {
        let copied = /* @__PURE__ */ new WeakSet();
        onReset.push(() => copied = /* @__PURE__ */ new WeakSet());
        const copyRoot = (el) => {
          var _a3, _b2, _c;
          return (_c = (_b2 = (_a3 = el == null ? void 0 : el.closest("[data-quiteafew-copy]")) != null ? _a3 : el == null ? void 0 : el.closest("pre")) != null ? _b2 : el == null ? void 0 : el.closest("code")) != null ? _c : null;
        };
        const record = (root) => {
          var _a3;
          sync();
          if (!root || copied.has(root) || root.closest("[data-quiteafew-ignore]")) return;
          copied.add(root);
          const named = (_a3 = root.getAttribute("data-quiteafew-copy")) == null ? void 0 : _a3.trim();
          emit(win, "Code Copy", { target: named ? named.slice(0, 80) : describeElement(root), path: pathname() });
        };
        listen(
          doc,
          "copy",
          (e) => {
            var _a3, _b2, _c;
            const anchor = elementOf((_b2 = (_a3 = win.getSelection) == null ? void 0 : _a3.call(win)) == null ? void 0 : _b2.anchorNode);
            record((_c = copyRoot(anchor)) != null ? _c : copyRoot(elementOf(e.target)));
          },
          true
        );
        listen(
          doc,
          "click",
          (e) => {
            var _a3;
            const el = (_a3 = elementOf(e.target)) == null ? void 0 : _a3.closest("[data-quiteafew-copy]");
            if (el && el.matches(COPY_BUTTON)) record(el);
          },
          true
        );
      }
      if (features.has("read")) {
        const selector = attr("article-auto") === "true" ? "[data-quiteafew-article],article" : "[data-quiteafew-article]";
        const override = parseFloat((_b = attr("read-min-seconds")) != null ? _b : "");
        const overrideMs = Number.isFinite(override) && override > 0 ? Math.min(600, Math.max(1, override)) * 1e3 : void 0;
        let reads = /* @__PURE__ */ new WeakMap();
        let finished = /* @__PURE__ */ new WeakSet();
        let last = Date.now();
        let lastScroll = 0;
        onReset.push(() => {
          reads = /* @__PURE__ */ new WeakMap();
          finished = /* @__PURE__ */ new WeakSet();
          last = Date.now();
        });
        const needed = (el) => {
          var _a3;
          if (overrideMs !== void 0) return overrideMs;
          const words = ((_a3 = el.textContent) != null ? _a3 : "").split(/\s+/).filter(Boolean).length;
          if (!words) return;
          const estimate = Math.max(10, Math.round(words / 250 * 60));
          return Math.min(120, Math.max(10, estimate / 2)) * 1e3;
        };
        const check = (elapsed) => {
          sync();
          if (doc.visibilityState === "hidden") return;
          const vh = win.innerHeight || doc.documentElement.clientHeight;
          doc.querySelectorAll(selector).forEach((el) => {
            var _a3;
            if (finished.has(el) || el.closest("[data-quiteafew-ignore]")) return;
            const rect = el.getBoundingClientRect();
            if (!(rect.height > 0 && vh > 0 && rect.bottom > 0 && rect.top < vh)) return;
            let r = reads.get(el);
            if (!r) reads.set(el, r = { ms: 0, scrolled: false });
            r.ms += elapsed;
            if ((vh - rect.top) / rect.height >= 0.8) r.scrolled = true;
            if (r.need === void 0) r.need = needed(el);
            if (!r.scrolled || r.need === void 0 || r.ms < r.need) return;
            finished.add(el);
            const named = (_a3 = el.getAttribute("data-quiteafew-article")) == null ? void 0 : _a3.trim();
            emit(win, "Article Read", { article: named ? named.slice(0, 80) : describeElement(el), path: pathname() });
          });
        };
        const id = win.setInterval(
          safe(() => {
            const now = Date.now();
            const elapsed = Math.min(Math.max(now - last, 0), 2e3);
            last = now;
            check(elapsed);
          }),
          1e3
        );
        undo.push(() => win.clearInterval(id));
        listen(
          doc,
          "scroll",
          () => {
            const now = Date.now();
            if (now - lastScroll < 150) return;
            lastScroll = now;
            check(0);
          },
          true
        );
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
      const media = {
        destroy() {
          undo.splice(0).forEach(safe((f) => f()));
          if (w.quiteafewMedia === media) delete w.quiteafewMedia;
        }
      };
      w.quiteafewMedia = media;
      return media;
    } catch (e) {
      return;
    }
  }

  var _a;
  initMedia(
    (_a = document.currentScript) != null ? _a : document.querySelector('script[src*="media.js"]')
  );
})();
