/**
 * Quite a Few media & content engagement (opt-in companion to script.js, loaded as media.js).
 *
 * Four aggregate signals, each sent as an ordinary custom event through `window.quiteafew(name, { props })`, so every
 * rule of the main script applies unchanged: consent mode, Global Privacy Control, opt-out, Do Not Track, excluded paths,
 * automated-browser filtering. If media.js loads first it queues onto the same `quiteafew.q` the pre-load stub uses.
 *
 *   data-media="video audio embeds copy read" (default: all five; list only the ones you want)
 *
 *   video, audio  "Media Play"     props.kind ("video" | "audio"), props.media, props.path      first play of an element
 *                 "Media Progress" props.kind, props.media, props.percent (25|50|75|100), props.path
 *                                  Muted autoplay elements without controls (background videos) are not engagement and are skipped.
 *   embeds        "Media Play" / "Media Progress" (percent 100) with props.kind "youtube" | "vimeo", from the player's own
 *                 postMessage events. Needs the player's messaging to be on for the iframe (YouTube: enablejsapi=1 with the
 *                 IFrame API, Vimeo: player.js); media.js only listens and never talks to the player.
 *   copy          "Code Copy"      props.target, props.path   a copy event inside <pre>, <code> or [data-quiteafew-copy], or a
 *                                  click on a button carrying data-quiteafew-copy. The copied text is never read.
 *   read          "Article Read"   props.article, props.path  an element with data-quiteafew-article (or every <article>
 *                                  with data-article-auto="true") scrolled at least 80% through, after enough time in view:
 *                                  half the estimated reading time (words / 250 per minute), between 10 and 120 seconds, or
 *                                  data-read-min-seconds (1-600) when set. Only the word count is used, the text never leaves.
 *
 * Privacy: no cookies, no identifiers, no query strings (media addresses are origin + path only), no copied text and no
 * free text. Each signal is sent at most once per element (or quartile) per page; single-page-app navigations start the
 * count again. Nothing here ever throws into the host page.
 */

import { describeElement } from "./ux";

type Props = Record<string, string | number | boolean>;
type Win = Window & typeof globalThis;
type Track = ((name: string, options?: { props?: Props }) => void) & { pageview?: unknown; q?: unknown[] };

export type Media = { destroy: () => void };

const MAX_QUEUE = 50;
const QUARTILES = [25, 50, 75, 100];
const YOUTUBE_HOST = /(^|\.)youtube(-nocookie)?\.com$/;
const VIMEO_HOST = "player.vimeo.com";
/** Email-like or number-heavy strings are never sent as a name. */
const PRIVATE = /@|\d{7,}/;
const COPY_BUTTON = 'button,[role="button"],input[type="button"],input[type="submit"],a';

/** Sends through the main script, or queues like its pre-load stub when it hasn't loaded yet. Never throws. */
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

const elementOf = (node: Node | null | undefined): Element | null =>
  (node && node.nodeType === 1 ? (node as Element) : node?.parentElement) ?? null;

/** Origin + path of an http(s) address, never the query string or fragment. Empty when it isn't one or looks private. */
function addressName(raw: string | null | undefined, base: string): string {
  try {
    if (!raw) return "";
    const u = new URL(raw, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    const out = u.origin + u.pathname;
    return PRIVATE.test(out) ? "" : out.slice(0, 100);
  } catch {
    return "";
  }
}

/** The name of a <video> or <audio>: data-quiteafew-media / -label, title, aria-label, or its source address. */
export function describeMedia(el: Element, base = "https://localhost/"): string {
  try {
    for (const name of ["data-quiteafew-media", "data-quiteafew-label"]) {
      const v = el.getAttribute(name)?.trim();
      if (v) return v.slice(0, 100);
    }
    for (const name of ["title", "aria-label"]) {
      const v = el.getAttribute(name)?.replace(/\s+/g, " ").trim();
      if (v && !PRIVATE.test(v)) return v.slice(0, 100);
    }
    const src = (el as HTMLMediaElement).currentSrc || el.getAttribute("src") || el.querySelector("source[src]")?.getAttribute("src");
    return addressName(src, base) || el.tagName.toLowerCase();
  } catch {
    return "unknown";
  }
}

/** The name of a YouTube or Vimeo iframe: data-quiteafew-media / -label, the video id from its address, title, or the kind. */
function describeEmbed(frame: Element | undefined, kind: string, base: string, fallbackId: unknown): string {
  try {
    if (frame) {
      for (const name of ["data-quiteafew-media", "data-quiteafew-label"]) {
        const v = frame.getAttribute(name)?.trim();
        if (v) return v.slice(0, 100);
      }
      // Path only: Vimeo's private "h" hash and every other query parameter stay behind.
      const src = frame.getAttribute("src");
      if (src) {
        const parts = new URL(src, base).pathname.split("/").filter(Boolean);
        const id = parts[parts.length - 1];
        if (id && /^[\w-]{1,40}$/.test(id) && !/^(embed|video|v|player)$/.test(id)) return id;
      }
    }
    if (typeof fallbackId === "string" && /^[\w-]{1,40}$/.test(fallbackId)) return fallbackId;
    const title = frame?.getAttribute("title")?.replace(/\s+/g, " ").trim();
    if (title && !PRIVATE.test(title)) return title.slice(0, 100);
  } catch {
    /* fall through */
  }
  return kind;
}

export function initMedia(script: HTMLScriptElement | null, win: Win = window): Media | undefined {
  try {
    if (!script) return;
    const w = win as unknown as { quiteafewMedia?: Media };
    if (w.quiteafewMedia) return w.quiteafewMedia;
    const doc = win.document;
    const attr = (name: string) => script.getAttribute("data-" + name);
    const features = new Set((attr("media") ?? "video audio embeds copy read").toLowerCase().split(/[\s,]+/));

    const undo: (() => void)[] = [];
    /** Handlers run inside the host page's events: swallow everything. */
    const safe =
      <A extends unknown[]>(fn: (...args: A) => void) =>
      (...args: A) => {
        try {
          fn(...args);
        } catch {
          /* ignore */
        }
      };
    const listen = (target: EventTarget, type: string, fn: (e: never) => void, capture = false) => {
      const h = safe(fn as (e: Event) => void) as EventListener;
      target.addEventListener(type, h, { capture, passive: true });
      undo.push(() => target.removeEventListener(type, h, capture));
    };
    const pathname = () => win.location.pathname;
    const base = () => win.location.href;

    // Once-per-page bookkeeping. A page is the path (plus a "#/route" fragment for hash routers).
    const pageKey = () => pathname() + (/^#!?\//.test(win.location.hash) ? win.location.hash : "");
    let page = pageKey();
    const onReset: (() => void)[] = [];
    /** Starts the per-page state again if the page changed (also checked lazily, so replaceState is covered). */
    const sync = () => {
      const k = pageKey();
      if (k === page) return;
      page = k;
      onReset.forEach(safe((f: () => void) => f()));
    };

    // ---- <video> and <audio> ---------------------------------------------------------------------------------------------
    const wantVideo = features.has("video");
    const wantAudio = features.has("audio");
    if (wantVideo || wantAudio) {
      let played = new WeakSet<Element>();
      /** The highest quartile already reported (or skipped over by seeking) per element. */
      let reached = new WeakMap<Element, number>();
      onReset.push(() => {
        played = new WeakSet();
        reached = new WeakMap();
      });
      const mediaOf = (e: Event): { el: HTMLMediaElement; kind: "video" | "audio" } | undefined => {
        const el = e.target as HTMLMediaElement | null;
        const tag = el?.tagName?.toLowerCase();
        if (!el || (tag !== "video" && tag !== "audio")) return;
        if ((tag === "video" ? !wantVideo : !wantAudio) || el.closest("[data-quiteafew-ignore]")) return;
        // A muted background loop with no controls is decoration, not something anyone chose to watch.
        if (el.hasAttribute("autoplay") && !el.hasAttribute("controls")) return;
        return { el, kind: tag };
      };
      const progress = (e: Event, ended: boolean) => {
        const m = mediaOf(e);
        if (!m) return;
        sync();
        let percent = 100;
        if (!ended) {
          const d = m.el.duration;
          if (!Number.isFinite(d) || d <= 0) return;
          percent = (m.el.currentTime / d) * 100;
        }
        let quartile = 0;
        for (const q of QUARTILES) if (percent >= q) quartile = q;
        if (quartile <= (reached.get(m.el) ?? 0)) return;
        reached.set(m.el, quartile);
        emit(win, "Media Progress", { kind: m.kind, media: describeMedia(m.el, base()), percent: quartile, path: pathname() });
      };
      // Media events don't bubble: listen while they travel down.
      listen(
        doc,
        "play",
        (e: Event) => {
          const m = mediaOf(e);
          if (!m) return;
          sync();
          if (played.has(m.el)) return;
          played.add(m.el);
          emit(win, "Media Play", { kind: m.kind, media: describeMedia(m.el, base()), path: pathname() });
        },
        true,
      );
      listen(doc, "timeupdate", (e: Event) => progress(e, false), true);
      listen(doc, "ended", (e: Event) => progress(e, true), true);
    }

    // ---- YouTube and Vimeo iframes -----------------------------------------------------------------------------------
    if (features.has("embeds")) {
      let embedPlayed = new WeakSet<object>();
      let embedEnded = new WeakSet<object>();
      let anonymous: Record<string, object> = {};
      onReset.push(() => {
        embedPlayed = new WeakSet();
        embedEnded = new WeakSet();
        anonymous = {};
      });
      listen(win, "message", (e: MessageEvent) => {
        let host = "";
        try {
          host = new URL(e.origin).hostname;
        } catch {
          return;
        }
        const kind = YOUTUBE_HOST.test(host) ? "youtube" : host === VIMEO_HOST ? "vimeo" : "";
        if (!kind) return;
        let data: unknown = e.data;
        if (typeof data === "string") {
          if (data.charAt(0) !== "{") return;
          data = JSON.parse(data);
        }
        if (!data || typeof data !== "object") return;
        const d = data as { event?: unknown; info?: { playerState?: unknown; videoData?: { video_id?: unknown } } | unknown };

        let state: "play" | "end" | undefined;
        if (kind === "youtube") {
          const info = d.info as { playerState?: unknown } | number | undefined;
          const s = d.event === "onStateChange" ? info : d.event === "infoDelivery" ? (info as { playerState?: unknown } | undefined)?.playerState : undefined;
          state = s === 1 ? "play" : s === 0 ? "end" : undefined;
        } else {
          state = d.event === "play" ? "play" : d.event === "finish" ? "end" : undefined;
        }
        if (!state) return;
        sync();

        let frame: Element | undefined;
        for (const f of Array.from(doc.querySelectorAll("iframe"))) {
          if (f.contentWindow && f.contentWindow === e.source) frame = f;
        }
        if (frame?.closest("[data-quiteafew-ignore]")) return;
        const key: object = frame ?? (e.source as object | null) ?? (anonymous[kind] ??= {});
        const videoId = (d.info as { videoData?: { video_id?: unknown } } | undefined)?.videoData?.video_id;
        const media = describeEmbed(frame, kind, base(), videoId);
        if (state === "play") {
          if (embedPlayed.has(key)) return;
          embedPlayed.add(key);
          emit(win, "Media Play", { kind, media, path: pathname() });
        } else {
          if (embedEnded.has(key)) return;
          embedEnded.add(key);
          emit(win, "Media Progress", { kind, media, percent: 100, path: pathname() });
        }
      });
    }

    // ---- Code copies ---------------------------------------------------------------------------------------------------
    if (features.has("copy")) {
      let copied = new WeakSet<Element>();
      onReset.push(() => (copied = new WeakSet()));
      /** An explicitly marked element wins, then the whole <pre>, then an inline <code>. */
      const copyRoot = (el: Element | null) => el?.closest("[data-quiteafew-copy]") ?? el?.closest("pre") ?? el?.closest("code") ?? null;
      const record = (root: Element | null) => {
        sync();
        if (!root || copied.has(root) || root.closest("[data-quiteafew-ignore]")) return;
        copied.add(root);
        const named = root.getAttribute("data-quiteafew-copy")?.trim();
        emit(win, "Code Copy", { target: named ? named.slice(0, 80) : describeElement(root), path: pathname() });
      };
      // Only where the selection starts is looked at: never the selected text itself.
      listen(
        doc,
        "copy",
        (e: Event) => {
          const anchor = elementOf(win.getSelection?.()?.anchorNode);
          record(copyRoot(anchor) ?? copyRoot(elementOf(e.target as Node | null)));
        },
        true,
      );
      listen(
        doc,
        "click",
        (e: Event) => {
          const el = elementOf(e.target as Node | null)?.closest("[data-quiteafew-copy]");
          if (el && el.matches(COPY_BUTTON)) record(el);
        },
        true,
      );
    }

    // ---- Article reads -------------------------------------------------------------------------------------------------
    if (features.has("read")) {
      const selector = attr("article-auto") === "true" ? "[data-quiteafew-article],article" : "[data-quiteafew-article]";
      const override = parseFloat(attr("read-min-seconds") ?? "");
      const overrideMs = Number.isFinite(override) && override > 0 ? Math.min(600, Math.max(1, override)) * 1000 : undefined;
      type Read = { ms: number; scrolled: boolean; need?: number };
      let reads = new WeakMap<Element, Read>();
      let finished = new WeakSet<Element>();
      let last = Date.now();
      let lastScroll = 0;
      onReset.push(() => {
        reads = new WeakMap();
        finished = new WeakSet();
        last = Date.now();
      });

      /** Time in view needed: half the estimated reading time, at least 10 and at most 120 seconds. */
      const needed = (el: Element): number | undefined => {
        if (overrideMs !== undefined) return overrideMs;
        const words = (el.textContent ?? "").split(/\s+/).filter(Boolean).length;
        if (!words) return;
        const estimate = Math.max(10, Math.round((words / 250) * 60));
        return Math.min(120, Math.max(10, estimate / 2)) * 1000;
      };
      const check = (elapsed: number) => {
        sync();
        if (doc.visibilityState === "hidden") return;
        const vh = win.innerHeight || doc.documentElement.clientHeight;
        doc.querySelectorAll(selector).forEach((el) => {
          if (finished.has(el) || el.closest("[data-quiteafew-ignore]")) return;
          const rect = el.getBoundingClientRect();
          if (!(rect.height > 0 && vh > 0 && rect.bottom > 0 && rect.top < vh)) return;
          let r = reads.get(el);
          if (!r) reads.set(el, (r = { ms: 0, scrolled: false }));
          r.ms += elapsed;
          // The bottom edge of the screen is at least 80% of the way down the article.
          if ((vh - rect.top) / rect.height >= 0.8) r.scrolled = true;
          if (r.need === undefined) r.need = needed(el);
          if (!r.scrolled || r.need === undefined || r.ms < r.need) return;
          finished.add(el);
          const named = el.getAttribute("data-quiteafew-article")?.trim();
          emit(win, "Article Read", { article: named ? named.slice(0, 80) : describeElement(el), path: pathname() });
        });
      };
      const id = win.setInterval(
        safe(() => {
          const now = Date.now();
          // A throttled or suspended tab doesn't get credit for the gap.
          const elapsed = Math.min(Math.max(now - last, 0), 2000);
          last = now;
          check(elapsed);
        }),
        1000,
      ) as unknown as number;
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
        true,
      );
    }

    // ---- Single-page-app navigation -----------------------------------------------------------------------------------
    const history = win.history;
    const origPush = history.pushState;
    const patched = function (this: History, ...args: Parameters<History["pushState"]>) {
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

    const media: Media = {
      destroy() {
        undo.splice(0).forEach(safe((f: () => void) => f()));
        if (w.quiteafewMedia === media) delete w.quiteafewMedia;
      },
    };
    w.quiteafewMedia = media;
    return media;
  } catch {
    return;
  }
}
