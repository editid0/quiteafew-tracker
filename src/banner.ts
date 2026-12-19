/**
 * Quite a Few privacy banner (banner.js): an optional companion to script.js for websites that want a ready-made
 * consent banner or opt-out notice.
 *
 *   <script defer src="https://stats.example.com/banner.js" data-mode="consent" data-policy="/privacy"></script>
 *
 * data-mode="consent" (default): for script.js with data-consent="required". Accept / Decline; the choice is kept in
 * localStorage.quiteafew_consent ("granted" or "denied") and passed to quiteafew.consent() on every page load.
 * data-mode="notice": says visits are counted anonymously, with Opt out (quiteafew.optOut(), kept in
 * localStorage.quiteafew_ignore) and Dismiss (localStorage.quiteafew_notice_dismissed).
 * data-mode="auto": asks the collector's /api/banner endpoint which mode applies to the visitor's region ("consent",
 * "notice" or "none"). In "none" (or "notice" with data-notice="false"), consent is granted automatically and no
 * banner is shown. Fails closed to data-fallback ("consent" by default).
 *
 * Both have a drawer with the live status, the controls, and a short "What's counted" summary. data-transparency
 * (a URL) adds a link from the drawer to the site's own transparency page. The drawer makes no requests.
 * data-badge="true" keeps a small "Privacy" button in the corner that opens it (default: on after a choice in consent
 * mode, off in notice mode). window.quiteafewBanner.open() opens it from a site's own link.
 *
 * Nothing but the visitor's own choice is stored: no cookies, no identifiers. It never throws into the page, works
 * whether it loads before or after script.js, and does nothing the second time it's included.
 *
 * Options: data-position ("bottom-right", "bottom-left", "bottom-bar"), data-theme ("auto", "light", "dark"),
 * data-unstyled="true" (plain elements in the page with data-quiteafew-part attributes and no styles, for strict CSPs),
 * data-heading, data-message, data-accept-label, data-decline-label, data-opt-out-label, data-dismiss-label,
 * data-policy (URL), data-policy-label, data-transparency (URL), data-transparency-label.
 */

import type { Tracker } from "./tracker";

type Win = Window & typeof globalThis;
/** What applies to this browser now. "declined" and "pending" (no choice yet) only happen in consent mode. */
export type BannerStatus = "counted" | "opted-out" | "gpc" | "declined" | "pending";
export type BannerController = {
  /** Opens the privacy drawer. */
  open: () => void;
  close: () => void;
  status: () => BannerStatus;
  /** Removes everything the banner added to the page. */
  destroy: () => void;
};
type Stub = Partial<Tracker> & ((...args: unknown[]) => void);

const CONSENT = "quiteafew_consent";
const IGNORE = "quiteafew_ignore";
const DISMISSED = "quiteafew_notice_dismissed";
const GLOBAL = "quiteafewBanner";

const TEXT = {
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
    "No cookies and no tracking across other websites.",
  ],
  transparency: "How this site's analytics works",
  status: {
    counted: "Your visits are counted anonymously, without cookies.",
    "opted-out": "You've opted out: your visits to this site aren't counted.",
    gpc: "Opt-out request honored: your browser's Global Privacy Control signal is respected, so your visits aren't counted here.",
    declined: "You declined: your visits to this site aren't counted.",
    pending: "Nothing is counted until you accept.",
  } as Record<BannerStatus, string>,
};

const LIGHT = "--bg:#fff;--fg:#1c1f1e;--mu:#525a56;--bd:#d6dad8;--ac:#14795a;--on:#fff;--sh:0 8px 24px rgba(0,0,0,.12)";
const DARK = "--bg:#1b1e1d;--fg:#eceeed;--mu:#aeb4b1;--bd:#3a403d;--ac:#41a983;--on:#0e1a14;--sh:0 8px 24px rgba(0,0,0,.5)";
// Colours from docs/brand.md; text and buttons are ≥ 4.5:1 on their background in both themes.
const CSS = `:host{all:initial}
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

export function initBanner(script: HTMLScriptElement | null, win: Win = window): BannerController | undefined {
  try {
    if (!script) return;
    const existing = (win as unknown as Record<string, BannerController | undefined>)[GLOBAL];
    if (existing) return existing;
    return create(script, win);
  } catch (err) {
    try {
      win.console?.warn?.("[quiteafew] banner not shown:", err);
    } catch {
      /* nothing to report to */
    }
  }
}

function create(script: HTMLScriptElement, win: Win): BannerController {
  const doc = win.document;
  const nav = win.navigator;
  const attr = (name: string) => script.getAttribute("data-" + name);
  const rawMode = attr("mode");
  const autoMode = rawMode === "auto";
  const allowNotice = attr("notice") !== "false";
  const fallbackMode: "consent" | "notice" | "none" =
    rawMode === "auto" && /^(consent|notice|none)$/.test(attr("fallback") || "")
      ? (attr("fallback") as "consent" | "notice" | "none")
      : "consent";
  let activeMode: "consent" | "notice" | "none" = rawMode === "notice" ? "notice" : "consent";
  const isConsent = () => activeMode === "consent";
  const unstyled = attr("unstyled") === "true";
  const theme = /^(light|dark)$/.test(attr("theme") || "") ? attr("theme")! : "auto";
  const position = /^bottom-(left|bar)$/.test(attr("position") || "") ? attr("position")! : "bottom-right";
  const badgeAttr = attr("badge");
  const gpcSignal = (nav as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

  // script.js: the other tag with data-site, preferably one named script.js.
  const tagged = Array.prototype.slice.call(doc.querySelectorAll("script[data-site]")).filter((s: HTMLScriptElement) => s !== script) as HTMLScriptElement[];
  const tracker = tagged.find((s) => /script\.js/.test(s.src)) || tagged[0];
  const siteId = attr("site") || tracker?.getAttribute("data-site") || "";
  /** An http(s) link from a data attribute, or "" (never javascript: or data: URLs). */
  const link = (name: string) => {
    try {
      const p = attr(name);
      return p && /^https?:$/.test(new URL(p, win.location.href).protocol) ? p : "";
    } catch {
      return "";
    }
  };
  const policy = link("policy");
  const transparency = link("transparency");
  if ((rawMode !== "notice") && tracker && tracker.getAttribute("data-consent") !== "required") {
    win.console?.warn?.('[quiteafew] banner: script.js has no data-consent="required", so visits are counted before anyone accepts');
  }

  const get = (key: string) => {
    try {
      return win.localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const put = (key: string, value: string | null) => {
    try {
      if (value === null) win.localStorage.removeItem(key);
      else win.localStorage.setItem(key, value);
    } catch {
      /* storage unavailable: the choice applies to this page only */
    }
  };
  /** Event handlers must never throw into the page. */
  const safe =
    <A extends unknown[]>(fn: (...args: A) => void) =>
    (...args: A) => {
      try {
        fn(...args);
      } catch (err) {
        win.console?.warn?.("[quiteafew] banner:", err);
      }
    };

  const stub = () => (win as unknown as { quiteafew?: Stub }).quiteafew;
  const trackerStatus = () => {
    try {
      const q = stub();
      return typeof q?.status === "function" ? q.status() : undefined;
    } catch {
      return undefined;
    }
  };
  function status(): BannerStatus {
    if (gpcSignal && trackerStatus() === "gpc") return "gpc";
    if (isConsent()) {
      const c = choice();
      if (c === "denied") return "declined";
      if (c !== "granted") return "pending";
    }
    return trackerStatus() === "opted-out" || get(IGNORE) === "true" ? "opted-out" : "counted";
  }
  // A choice made on this page stands even if storage is unavailable.
  let memory: string | null = null;
  const choice = () => memory || get(CONSENT);

  /** Passes consent to script.js, or, if it hasn't loaded yet, to the pre-load stub it reads when it starts. */
  function applyConsent(granted: boolean) {
    const w = win as unknown as { quiteafew?: Stub };
    let q = w.quiteafew;
    if (typeof q?.consent === "function") return q.consent(granted);
    if (!q) {
      const s: Stub = function () {
        ((s.q = s.q || []) as IArguments[]).push(arguments);
      };
      q = w.quiteafew = s;
    }
    q.c = granted;
  }
  function setOptOut(out: boolean) {
    try {
      const q = stub();
      const f = out ? q?.optOut : q?.optIn;
      if (typeof f === "function" && typeof q?.status === "function") return f.call(q);
    } catch {
      /* fall back to storing it ourselves */
    }
    put(IGNORE, out ? "true" : null);
  }

  // Elements: one tree, in a shadow root (styled) or straight in the page (unstyled).
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, part: string, text?: string, parent?: Element): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag);
    e.setAttribute("data-quiteafew-part", part);
    if (!unstyled) e.className = part;
    if (text) e.textContent = text;
    parent?.appendChild(e);
    return e;
  };
  const button = (part: string, text: string, parent: Element, onClick: () => void) => {
    const b = el("button", part, text, parent);
    b.type = "button";
    b.addEventListener("click", safe(onClick));
    return b;
  };
  const policyLink = (parent: Element) => {
    if (!policy) return;
    const a = el("a", "policy", attr("policy-label") || "Privacy policy", parent);
    a.href = policy;
  };

  const host = doc.createElement("div");
  host.setAttribute("data-quiteafew-banner", "");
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
    root = el("div", "root", undefined, shadow as unknown as Element);
  }
  root.setAttribute("data-mode", activeMode);
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-position", position);

  // Banner
  const banner = el("section", "banner", undefined, root);
  banner.setAttribute("role", "region");
  const headingEl = el("p", "heading", "", banner);
  const messageEl = el("p", "message", "", banner);
  const gpcLine = el("p", "gpc", TEXT.gpcNotice, banner);
  const actions = el("div", "actions", undefined, banner);
  const needConsentUi = rawMode !== "notice";
  const needNoticeUi = rawMode === "notice" || autoMode;
  const acceptBtn = needConsentUi ? button("accept", attr("accept-label") || "Accept", actions, () => choose(true)) : undefined;
  const declineBtn = needConsentUi ? button("decline", attr("decline-label") || "Decline", actions, () => choose(false)) : undefined;
  const optOutButton = needNoticeUi
    ? button("opt-out", attr("opt-out-label") || "Opt out", actions, () => {
        setOptOut(true);
        dismiss();
      })
    : undefined;
  const dismissBtn = needNoticeUi ? button("dismiss", attr("dismiss-label") || "Dismiss", actions, dismiss) : undefined;
  const details = button("details", "Details", actions, () => open(details));
  details.setAttribute("aria-haspopup", "dialog");
  policyLink(actions);

  // Drawer
  const drawer = el("div", "drawer", undefined, root);
  drawer.setAttribute("role", "dialog");
  drawer.setAttribute("aria-label", "Privacy");
  drawer.tabIndex = -1;
  const head = el("div", "drawer-head", undefined, drawer);
  el("h2", "drawer-heading", "Privacy", head);
  button("close", "Close", head, () => close());
  el("p", "intro", TEXT.intro, drawer);
  const statusLine = el("p", "status", undefined, drawer);
  statusLine.setAttribute("aria-live", "polite");
  const controls = el("div", "controls", undefined, drawer);
  const choiceAccept = needConsentUi ? button("choice-accept", attr("accept-label") || "Accept", controls, () => choose(true)) : undefined;
  const choiceDecline = needConsentUi ? button("choice-decline", attr("decline-label") || "Decline", controls, () => choose(false)) : undefined;
  const noticeToggle = needNoticeUi
    ? button("toggle", "", controls, () => {
        setOptOut(status() === "counted");
        refresh();
      })
    : undefined;
  el("h3", "counted-heading", TEXT.countedHeading, drawer);
  const countedList = el("ul", "counted-list", undefined, drawer);
  for (const line of TEXT.counted) el("li", "counted-item", line, countedList);
  if (transparency) {
    const a = el("a", "transparency", attr("transparency-label") || TEXT.transparency, drawer);
    a.href = transparency;
  }
  policyLink(drawer);

  // Badge
  const badge = button("badge", "Privacy", root, () => open(badge));
  badge.setAttribute("aria-haspopup", "dialog");

  // State
  let closed = false; // banner closed on this page by a choice
  let drawerOpen = false;
  let opener: HTMLElement | null = null;
  let gpcWaiting = gpcSignal; // don't flash a banner that Global Privacy Control will make unnecessary
  let regionWaiting = autoMode; // don't flash a banner while checking which mode applies to this region
  let timer: number | undefined;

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

  function bannerWanted(s: BannerStatus): boolean {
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
    const badgeWanted = badgeAttr === "true" || (badgeAttr !== "false" && cm && !regionWaiting && (s !== "pending" || closed));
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

  function choose(granted: boolean) {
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
  function open(from?: HTMLElement) {
    opener = from || (doc.activeElement as HTMLElement | null);
    drawerOpen = true;
    refresh();
    try {
      drawer.focus();
    } catch {
      /* not focusable yet */
    }
  }
  function close() {
    if (!drawerOpen) return;
    drawerOpen = false;
    refresh();
    // Back to what opened it, or to the badge if the banner it came from has gone.
    const target = opener && !opener.closest("[hidden]") ? opener : !badge.hidden ? badge : null;
    opener = null;
    try {
      target?.focus();
    } catch {
      /* nothing to focus */
    }
  }

  const onKey = safe((e: KeyboardEvent) => {
    if (e.key === "Escape" && drawerOpen) close();
  });
  doc.addEventListener("keydown", onKey);

  // Apply a choice made on an earlier page before anything else.
  const savedConsent = get(CONSENT);
  if ((isConsent() || autoMode) && (savedConsent === "granted" || savedConsent === "denied")) {
    activeMode = "consent";
    regionWaiting = false;
    applyConsent(savedConsent === "granted");
  } else if (autoMode) {
    const settleRegion = safe((resolved: "consent" | "notice" | "none") => {
      activeMode = resolved === "notice" && !allowNotice ? "none" : resolved;
      regionWaiting = false;
      if (activeMode !== "consent") applyConsent(true);
      refresh();
    });
    const base = script.src || tracker?.src || win.location.href;
    if (siteId && typeof win.fetch === "function") {
      try {
        const url = new URL("api/banner?site=" + encodeURIComponent(siteId), base).href;
        win
          .fetch(url, { credentials: "omit" })
          .then((res) => (res.ok ? res.json() : null))
          .then(
            (data: { mode?: unknown } | null) => {
              const m = data && typeof data.mode === "string" && /^(consent|notice|none)$/.test(data.mode) ? (data.mode as "consent" | "notice" | "none") : fallbackMode;
              settleRegion(m);
            },
            () => settleRegion(fallbackMode),
          );
      } catch {
        settleRegion(fallbackMode);
      }
    } else {
      settleRegion(fallbackMode);
    }
  }

  // With Global Privacy Control, script.js asks the server whether this website honours it; wait briefly for the
  // answer (and for script.js, if it loads later) before deciding whether the banner is needed.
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

  const controller: BannerController = {
    open: safe(() => open()),
    close: safe(() => close()),
    status: () => {
      try {
        return status();
      } catch {
        return "counted";
      }
    },
    destroy: safe(() => {
      if (timer !== undefined) win.clearTimeout(timer);
      doc.removeEventListener("keydown", onKey);
      host.remove();
      if ((win as unknown as Record<string, unknown>)[GLOBAL] === controller) delete (win as unknown as Record<string, unknown>)[GLOBAL];
    }),
  };
  (win as unknown as Record<string, unknown>)[GLOBAL] = controller;
  return controller;
}
