"use strict";
(() => {
  var CONSENT = "quiteafew_consent";
  var IGNORE = "quiteafew_ignore";
  var DISMISSED = "quiteafew_notice_dismissed";
  var GLOBAL = "quiteafewBanner";
  var TEXT = {
    consentHeading: "Count this visit?",
    consentMessage: "This site uses Quite a Few to count visits. It sets no cookies and doesn't keep your IP address. Nothing is counted until you accept.",
    noticeHeading: "Visits are counted",
    noticeMessage: "This site counts visits anonymously with Quite a Few, without cookies. You can opt out at any time.",
    gpcNotice: "Opt-out request honored (Global Privacy Control): your browser's signal is respected, so your visits aren't counted here.",
    accepted: "You accepted: your visits are counted anonymously, without cookies.",
    intro: "Quite a Few counts visits to this site without cookies. Your choice is kept in this browser only.",
    countedHeading: "What's counted",
    counted: [
      "The address of the page, without anything after a ? (no query strings).",
      "Your screen size and browser type.",
      "The website you came from, by its domain only.",
      "Your country, worked out from your IP address. The IP address is discarded straight away and never stored.",
      "No cookies and no tracking across other websites."
    ],
    transparency: "How this site's analytics works",
    status: {
      counted: "Your visits are counted anonymously, without cookies.",
      "opted-out": "You've opted out: your visits to this site aren't counted.",
      gpc: "Opt-out request honored: your browser's Global Privacy Control signal is respected, so your visits aren't counted here.",
      declined: "You declined: your visits to this site aren't counted.",
      pending: "Nothing is counted until you accept."
    }
  };
  var LIGHT = "--bg:#fff;--fg:#1c1f1e;--mu:#525a56;--bd:#d6dad8;--ac:#14795a;--on:#fff;--sh:0 8px 24px rgba(0,0,0,.12)";
  var DARK = "--bg:#1b1e1d;--fg:#eceeed;--mu:#aeb4b1;--bd:#3a403d;--ac:#41a983;--on:#0e1a14;--sh:0 8px 24px rgba(0,0,0,.5)";
  var CSS = `:host{all:initial}
.root{${LIGHT};font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--fg)}
@media (prefers-color-scheme:dark){.root:not([data-theme=light]){${DARK}}}
.root[data-theme=dark]{${DARK}}
*{box-sizing:border-box}
[hidden]{display:none!important}
.banner,.drawer,.badge{position:fixed;z-index:2147483000;bottom:16px;right:16px;background:var(--bg);color:var(--fg);border:1px solid var(--bd);box-shadow:var(--sh)}
.banner,.drawer{width:360px;max-width:calc(100vw - 32px);border-radius:12px;padding:16px}
.drawer{max-height:calc(100vh - 32px);overflow:auto}
[data-position=bottom-left] .banner,[data-position=bottom-left] .drawer,[data-position=bottom-left] .badge{right:auto;left:16px}
[data-position=bottom-bar] .banner{left:0;right:0;bottom:0;width:auto;max-width:none;border-radius:0;border-width:1px 0 0;display:flex;flex-wrap:wrap;align-items:center;gap:8px 24px;padding:12px 16px}
[data-position=bottom-bar] .banner .message{flex:1 1 320px;margin:0}
[data-position=bottom-bar] .banner .heading{flex:0 0 100%;margin:0}
.heading,.drawer-heading{margin:0 0 4px;font-size:16px;font-weight:600;letter-spacing:-.01em}
p{margin:0 0 12px}
.message,.intro,.note{color:var(--mu)}
.status{font-weight:500}
.actions,.controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.controls{margin-bottom:16px}
button{font:inherit;font-weight:500;color:var(--fg);background:transparent;border:1px solid var(--bd);border-radius:8px;padding:6px 12px;cursor:pointer}
button:hover{background:color-mix(in srgb,var(--fg) 6%,transparent)}
button[disabled]{cursor:default;opacity:.65}
.accept,[aria-pressed=true]{background:var(--ac);border-color:var(--ac);color:var(--on)}
.accept:hover,[aria-pressed=true]:hover{background:var(--ac)}
button:focus-visible,a:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.drawer:focus{outline:none}
a{color:var(--ac);text-underline-offset:2px}
.policy{margin-left:4px}
.badge{border-radius:999px;padding:4px 12px;font-size:12px}
.drawer-head{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px}
.close{padding:2px 8px;font-size:12px}
.counted-heading{margin:0 0 4px;font-size:14px;font-weight:600}
.counted-list{margin:0 0 12px;padding-left:20px;color:var(--mu)}
.counted-list li{margin:0 0 4px}
.transparency{display:inline-block;margin:0 12px 0 0}
@media (prefers-reduced-motion:no-preference){.banner,.drawer{animation:qa-in .18s ease-out}}
@keyframes qa-in{from{opacity:0;transform:translateY(8px)}}`;
  function initBanner(script, win = window) {
    var _a2, _b;
    try {
      if (!script) return;
      const existing = win[GLOBAL];
      if (existing) return existing;
      return create(script, win);
    } catch (err) {
      try {
        (_b = (_a2 = win.console) == null ? void 0 : _a2.warn) == null ? void 0 : _b.call(_a2, "[quiteafew] banner not shown:", err);
      } catch (e) {
      }
    }
  }
  function create(script, win) {
    var _a2, _b;
    const doc = win.document;
    const nav = win.navigator;
    const attr = (name) => script.getAttribute("data-" + name);
    const rawMode = attr("mode");
    const autoMode = rawMode === "auto";
    const allowNotice = attr("notice") !== "false";
    const fallbackMode = rawMode === "auto" && /^(consent|notice|none)$/.test(attr("fallback") || "") ? attr("fallback") : "consent";
    let activeMode = rawMode === "notice" ? "notice" : "consent";
    const isConsent = () => activeMode === "consent";
    const unstyled = attr("unstyled") === "true";
    const theme = /^(light|dark)$/.test(attr("theme") || "") ? attr("theme") : "auto";
    const position = /^bottom-(left|bar)$/.test(attr("position") || "") ? attr("position") : "bottom-right";
    const badgeAttr = attr("badge");
    const gpcSignal = nav.globalPrivacyControl === true;
    const tagged = Array.prototype.slice.call(doc.querySelectorAll("script[data-site]")).filter((s) => s !== script);
    const tracker = tagged.find((s) => /script\.js/.test(s.src)) || tagged[0];
    const siteId = attr("site") || (tracker == null ? void 0 : tracker.getAttribute("data-site")) || "";
    const link = (name) => {
      try {
        const p = attr(name);
        return p && /^https?:$/.test(new URL(p, win.location.href).protocol) ? p : "";
      } catch (e) {
        return "";
      }
    };
    const policy = link("policy");
    const transparency = link("transparency");
    if (rawMode !== "notice" && tracker && tracker.getAttribute("data-consent") !== "required") {
      (_b = (_a2 = win.console) == null ? void 0 : _a2.warn) == null ? void 0 : _b.call(_a2, '[quiteafew] banner: script.js has no data-consent="required", so visits are counted before anyone accepts');
    }
    const get = (key) => {
      try {
        return win.localStorage.getItem(key);
      } catch (e) {
        return null;
      }
    };
    const put = (key, value) => {
      try {
        if (value === null) win.localStorage.removeItem(key);
        else win.localStorage.setItem(key, value);
      } catch (e) {
      }
    };
    const safe = (fn) => (...args) => {
      var _a3, _b2;
      try {
        fn(...args);
      } catch (err) {
        (_b2 = (_a3 = win.console) == null ? void 0 : _a3.warn) == null ? void 0 : _b2.call(_a3, "[quiteafew] banner:", err);
      }
    };
    const stub = () => win.quiteafew;
    const trackerStatus = () => {
      try {
        const q = stub();
        return typeof (q == null ? void 0 : q.status) === "function" ? q.status() : void 0;
      } catch (e) {
        return void 0;
      }
    };
    function status() {
      if (gpcSignal && trackerStatus() === "gpc") return "gpc";
      if (isConsent()) {
        const c = choice();
        if (c === "denied") return "declined";
        if (c !== "granted") return "pending";
      }
      return trackerStatus() === "opted-out" || get(IGNORE) === "true" ? "opted-out" : "counted";
    }
    let memory = null;
    const choice = () => memory || get(CONSENT);
    function applyConsent(granted) {
      const w = win;
      let q = w.quiteafew;
      if (typeof (q == null ? void 0 : q.consent) === "function") return q.consent(granted);
      if (!q) {
        const s = function() {
          (s.q = s.q || []).push(arguments);
        };
        q = w.quiteafew = s;
      }
      q.c = granted;
    }
    function setOptOut(out) {
      try {
        const q = stub();
        const f = out ? q == null ? void 0 : q.optOut : q == null ? void 0 : q.optIn;
        if (typeof f === "function" && typeof (q == null ? void 0 : q.status) === "function") return f.call(q);
      } catch (e) {
      }
      put(IGNORE, out ? "true" : null);
    }
    const el = (tag, part, text, parent) => {
      const e = doc.createElement(tag);
      e.setAttribute("data-quiteafew-part", part);
      if (!unstyled) e.className = part;
      if (text) e.textContent = text;
      parent == null ? void 0 : parent.appendChild(e);
      return e;
    };
    const button = (part, text, parent, onClick) => {
      const b = el("button", part, text, parent);
      b.type = "button";
      b.addEventListener("click", safe(onClick));
      return b;
    };
    const policyLink = (parent) => {
      if (!policy) return;
      const a = el("a", "policy", attr("policy-label") || "Privacy policy", parent);
      a.href = policy;
    };
    const host = doc.createElement("div");
    host.setAttribute("data-quiteafew-banner", "");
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
    root.setAttribute("data-mode", activeMode);
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-position", position);
    const banner = el("section", "banner", void 0, root);
    banner.setAttribute("role", "region");
    const headingEl = el("p", "heading", "", banner);
    const messageEl = el("p", "message", "", banner);
    const gpcLine = el("p", "gpc", TEXT.gpcNotice, banner);
    const actions = el("div", "actions", void 0, banner);
    const needConsentUi = rawMode !== "notice";
    const needNoticeUi = rawMode === "notice" || autoMode;
    const acceptBtn = needConsentUi ? button("accept", attr("accept-label") || "Accept", actions, () => choose(true)) : void 0;
    const declineBtn = needConsentUi ? button("decline", attr("decline-label") || "Decline", actions, () => choose(false)) : void 0;
    const optOutButton = needNoticeUi ? button("opt-out", attr("opt-out-label") || "Opt out", actions, () => {
      setOptOut(true);
      dismiss();
    }) : void 0;
    const dismissBtn = needNoticeUi ? button("dismiss", attr("dismiss-label") || "Dismiss", actions, dismiss) : void 0;
    const details = button("details", "Details", actions, () => open(details));
    details.setAttribute("aria-haspopup", "dialog");
    policyLink(actions);
    const drawer = el("div", "drawer", void 0, root);
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-label", "Privacy");
    drawer.tabIndex = -1;
    const head = el("div", "drawer-head", void 0, drawer);
    el("h2", "drawer-heading", "Privacy", head);
    button("close", "Close", head, () => close());
    el("p", "intro", TEXT.intro, drawer);
    const statusLine = el("p", "status", void 0, drawer);
    statusLine.setAttribute("aria-live", "polite");
    const controls = el("div", "controls", void 0, drawer);
    const choiceAccept = needConsentUi ? button("choice-accept", attr("accept-label") || "Accept", controls, () => choose(true)) : void 0;
    const choiceDecline = needConsentUi ? button("choice-decline", attr("decline-label") || "Decline", controls, () => choose(false)) : void 0;
    const noticeToggle = needNoticeUi ? button("toggle", "", controls, () => {
      setOptOut(status() === "counted");
      refresh();
    }) : void 0;
    el("h3", "counted-heading", TEXT.countedHeading, drawer);
    const countedList = el("ul", "counted-list", void 0, drawer);
    for (const line of TEXT.counted) el("li", "counted-item", line, countedList);
    if (transparency) {
      const a = el("a", "transparency", attr("transparency-label") || TEXT.transparency, drawer);
      a.href = transparency;
    }
    policyLink(drawer);
    const badge = button("badge", "Privacy", root, () => open(badge));
    badge.setAttribute("aria-haspopup", "dialog");
    let closed = false;
    let drawerOpen = false;
    let opener = null;
    let gpcWaiting = gpcSignal;
    let regionWaiting = autoMode;
    let timer;
    function syncModeUi() {
      const cm = isConsent();
      const heading = attr("heading") || (cm ? TEXT.consentHeading : TEXT.noticeHeading);
      root.setAttribute("data-mode", activeMode);
      banner.setAttribute("aria-label", heading);
      headingEl.textContent = heading;
      messageEl.textContent = attr("message") || (cm ? TEXT.consentMessage : TEXT.noticeMessage);
      if (acceptBtn) acceptBtn.hidden = !cm;
      if (declineBtn) declineBtn.hidden = !cm;
      if (dismissBtn) dismissBtn.hidden = cm;
      if (choiceAccept) choiceAccept.hidden = !cm;
      if (choiceDecline) choiceDecline.hidden = !cm;
      if (noticeToggle) noticeToggle.hidden = cm;
    }
    function bannerWanted(s) {
      if (closed || gpcWaiting || regionWaiting || activeMode === "none") return false;
      if (isConsent()) return s === "pending";
      return get(DISMISSED) !== "true" && s !== "opted-out";
    }
    function refresh() {
      syncModeUi();
      const cm = isConsent();
      const s = status();
      const showBanner = bannerWanted(s) && !drawerOpen;
      banner.hidden = !showBanner;
      gpcLine.hidden = s !== "gpc";
      if (optOutButton) optOutButton.hidden = cm || s !== "counted";
      const badgeWanted = badgeAttr === "true" || badgeAttr !== "false" && cm && !regionWaiting && (s !== "pending" || closed);
      badge.hidden = !badgeWanted || showBanner || drawerOpen;
      badge.setAttribute("aria-expanded", String(drawerOpen));
      drawer.hidden = !drawerOpen;
      statusLine.textContent = cm && s === "counted" ? TEXT.accepted : TEXT.status[s];
      if (cm && choiceAccept && choiceDecline) {
        const c = choice();
        choiceAccept.setAttribute("aria-pressed", String(c === "granted"));
        choiceDecline.setAttribute("aria-pressed", String(c === "denied"));
        choiceAccept.disabled = s === "gpc";
        choiceDecline.disabled = s === "gpc";
      } else if (noticeToggle) {
        noticeToggle.disabled = s === "gpc";
        noticeToggle.textContent = s === "counted" ? attr("opt-out-label") || "Opt out" : s === "gpc" ? "Not counted (Global Privacy Control)" : "Count my visits again";
      }
    }
    function choose(granted) {
      memory = granted ? "granted" : "denied";
      put(CONSENT, memory);
      applyConsent(granted);
      closed = true;
      refresh();
    }
    function dismiss() {
      put(DISMISSED, "true");
      closed = true;
      refresh();
    }
    function open(from) {
      opener = from || doc.activeElement;
      drawerOpen = true;
      refresh();
      try {
        drawer.focus();
      } catch (e) {
      }
    }
    function close() {
      if (!drawerOpen) return;
      drawerOpen = false;
      refresh();
      const target = opener && !opener.closest("[hidden]") ? opener : !badge.hidden ? badge : null;
      opener = null;
      try {
        target == null ? void 0 : target.focus();
      } catch (e) {
      }
    }
    const onKey = safe((e) => {
      if (e.key === "Escape" && drawerOpen) close();
    });
    doc.addEventListener("keydown", onKey);
    const savedConsent = get(CONSENT);
    if ((isConsent() || autoMode) && (savedConsent === "granted" || savedConsent === "denied")) {
      activeMode = "consent";
      regionWaiting = false;
      applyConsent(savedConsent === "granted");
    } else if (autoMode) {
      const settleRegion = safe((resolved) => {
        activeMode = resolved === "notice" && !allowNotice ? "none" : resolved;
        regionWaiting = false;
        if (activeMode !== "consent") applyConsent(true);
        refresh();
      });
      const base = script.src || (tracker == null ? void 0 : tracker.src) || win.location.href;
      if (siteId && typeof win.fetch === "function") {
        try {
          const url = new URL("api/banner?site=" + encodeURIComponent(siteId), base).href;
          win.fetch(url, { credentials: "omit" }).then((res) => res.ok ? res.json() : null).then(
            (data) => {
              const m = data && typeof data.mode === "string" && /^(consent|notice|none)$/.test(data.mode) ? data.mode : fallbackMode;
              settleRegion(m);
            },
            () => settleRegion(fallbackMode)
          );
        } catch (e) {
          settleRegion(fallbackMode);
        }
      } else {
        settleRegion(fallbackMode);
      }
    }
    if (gpcSignal) {
      let ticks = 0;
      const poll = safe(() => {
        ticks++;
        const honoured = status() === "gpc";
        if (honoured || ticks >= 15) gpcWaiting = false;
        refresh();
        if (!honoured && ticks < 30) timer = win.setTimeout(poll, 100);
      });
      timer = win.setTimeout(poll, 100);
    }
    const mount = safe(() => {
      if (!host.isConnected) doc.body.appendChild(host);
      refresh();
    });
    if (doc.body) mount();
    else doc.addEventListener("DOMContentLoaded", mount, { once: true });
    const controller = {
      open: safe(() => open()),
      close: safe(() => close()),
      status: () => {
        try {
          return status();
        } catch (e) {
          return "counted";
        }
      },
      destroy: safe(() => {
        if (timer !== void 0) win.clearTimeout(timer);
        doc.removeEventListener("keydown", onKey);
        host.remove();
        if (win[GLOBAL] === controller) delete win[GLOBAL];
      })
    };
    win[GLOBAL] = controller;
    return controller;
  }

  var _a;
  initBanner(
    (_a = document.currentScript) != null ? _a : document.querySelector('script[src*="banner.js"]')
  );
})();
