/**
 * Quite a Few tracking script.
 *
 * Loaded from a first-party origin — a customer CNAME (https://stats.example.com/script.js)
 * or a reverse-proxied path (https://example.com/_analytics/script.js). Events are sent to
 * `api/event` relative to the script's own URL, so no analytics hostname is hard-coded.
 *
 * Privacy: no cookies, no localStorage identifiers, no fingerprinting. Query strings are
 * reduced to campaign parameters before anything leaves the browser.
 *
 * Automatic events (opt in per type): data-track="outbound downloads forms contact 404" sends
 * "Outbound Link: Click" and "File Download" (props.url, without the query string),
 * "Form: Submission" (props.path; form fields are never read), "Email Link: Click" / "Phone Link: Click"
 * (props.path, never the address) and "404" (props.path) for pages whose title says they weren't found
 * or that have <meta name="quiteafew-404">.
 *
 * Engagement (on unless data-engagement="false"): when the visitor hides or leaves a page, an
 * "engagement" report with the page view's ID, the deepest scroll position (% of the page) and the
 * time the page was in the foreground since the last report. It is stored against the page view,
 * not counted as an event.
 *
 * Web Vitals and page weight (on with engagement unless data-vitals="false"): the engagement report also carries
 * LCP, FCP and TTFB (first page view of a page load), CLS and INP (each page view), the script behind the slowest
 * interaction (origin + path, from Long Animation Frames), and the bytes transferred for the page view.
 *
 * Accessibility preferences (unless data-preferences="false"): the first page view of a page load lists which display
 * preferences are on (reduced motion, forced colours, more contrast, dark mode, reduced transparency, inverted colours,
 * larger default text). The server only keeps daily totals of these, never per visit.
 *
 * Automated browsers (navigator.webdriver, e.g. AI agents operating a browser): page views are sent flagged
 * `automated` and recorded as agent traffic, not as visitors; nothing else is sent. data-agents="false" ignores
 * them entirely.
 *
 * Debugging: add data-debug="true" (or run localStorage.quiteafew_debug = "true") to log every
 * event, every skipped event with the reason, and the server's response to the console.
 */

type Props = Record<string, string | number | boolean>;
type TrackOptions = { props?: Props; revenue?: { amount: number | string; currency: string }; callback?: () => void };

export type Tracker = {
  (name: string, options?: TrackOptions): void;
  track: (name: string, options?: TrackOptions) => void;
  pageview: () => void;
  consent: (granted: boolean) => void;
  /** Stop counting this browser on this site (an objection; remembered in localStorage), or count it again. */
  optOut: () => void;
  optIn: () => void;
  /** "gpc" (Global Privacy Control honoured), "opted-out", or "counted". */
  status: () => "gpc" | "opted-out" | "counted";
  q?: IArguments[] | unknown[][];
  /** Consent given before the script loaded, recorded by the pre-load stub's `consent`. */
  c?: boolean;
};

/** Linear-time path pattern matcher: `*` is one segment, `**` any number; `/admin/**` also matches `/admin` itself. */
export function patternRegex(pattern: string): { test: (s: string) => boolean } {
  const tokenize = (pat: string): (string | number)[] => {
    const t: (string | number)[] = [];
    for (let i = 0; i < pat.length; i++) {
      if (pat[i] === "*") {
        if (pat[i + 1] === "*") {
          while (pat[i + 1] === "*") i++;
          if (t[t.length - 1] !== "**") t.push("**");
        } else if (t[t.length - 1] !== "*" && t[t.length - 1] !== "**") {
          t.push("*");
        }
      } else {
        t.push(pat.charCodeAt(i));
      }
    }
    return t;
  };
  const run = (tokens: (string | number)[], s: string): boolean => {
    const n = s.length;
    let dp = new Uint8Array(n + 1);
    dp[0] = 1;
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      const next = new Uint8Array(n + 1);
      if (tok === "**") {
        next[0] = dp[0]!;
        for (let j = 1; j <= n; j++) next[j] = dp[j]! | next[j - 1]!;
      } else if (tok === "*") {
        next[0] = dp[0]!;
        for (let j = 1; j <= n; j++) next[j] = dp[j]! | (s.charCodeAt(j - 1) !== 47 ? next[j - 1]! : 0);
      } else {
        for (let j = 1; j <= n; j++) if (dp[j - 1] && s.charCodeAt(j - 1) === tok) next[j] = 1;
      }
      dp = next;
    }
    return dp[n] === 1;
  };
  const p = pattern.trim();
  if (p.endsWith("/**")) {
    const base = p.slice(0, -3);
    const a = tokenize(base);
    const b = tokenize(`${base}/**`);
    return { test: (s: string) => run(a, s) || run(b, s) };
  }
  const t = tokenize(p);
  return { test: (s: string) => run(t, s) };
}

const DOWNLOAD = /\.(pdf|xlsx?|docx?|pptx?|csv|txt|zip|t?gz|rar|7z|dmg|exe|msi|pkg|deb|apk|iso|mp3|mp4|mov|epub)$/i;
/** Query parameters kept in page addresses (campaign tags); everything else is removed before sending. */
export const KEEP_PARAMS = /^(utm_(source|medium|campaign|content|term)|ref|source)$/;

/**
 * Display preferences that are on, as short codes ("rm,dk"). Only daily totals are kept on the server. Exported for
 * the transparency page's preview, so it reports exactly what this script would.
 */
export function displayPreferences(win: Window & typeof globalThis = window): string {
  const doc = win.document;
  const mq = (q: string) => {
    try {
      return win.matchMedia(q).matches;
    } catch {
      return false;
    }
  };
  const p: string[] = [];
  const queries: Record<string, string> = {
    rm: "(prefers-reduced-motion: reduce)",
    fc: "(forced-colors: active)",
    mc: "(prefers-contrast: more)",
    dk: "(prefers-color-scheme: dark)",
    rt: "(prefers-reduced-transparency: reduce)",
    ic: "(inverted-colors: inverted)",
  };
  for (const code in queries) if (mq(queries[code]!)) p.push(code);
  try {
    // The browser's default text size ("medium") is larger than usual.
    const d = doc.createElement("div");
    d.style.cssText = "position:absolute;visibility:hidden;font-size:medium";
    doc.body.appendChild(d);
    if (parseFloat(win.getComputedStyle(d).fontSize) > 16) p.push("lt");
    d.remove();
  } catch {
    /* no body yet */
  }
  return p.join(",");
}

export function init(script: HTMLScriptElement | null, win: Window & typeof globalThis = window): Tracker | undefined {
  if (!script) return;
  const doc = win.document;
  const nav = win.navigator;
  const attr = (name: string) => script.getAttribute("data-" + name);

  // Included twice? Keep the first instance so nothing is counted double.
  const existing = (win as unknown as { quiteafew?: Tracker }).quiteafew;
  if (existing && typeof existing.pageview === "function") return existing;

  let debug = attr("debug") === "true";
  try {
    if (win.localStorage.getItem("quiteafew_debug") === "true") debug = true;
  } catch {
    /* storage unavailable */
  }
  const log = (...args: unknown[]) => {
    if (debug) win.console?.info?.("[quiteafew]", ...args);
  };

  const site = attr("site");
  if (!site) {
    win.console?.warn("[quiteafew] Missing data-site attribute");
    return;
  }
  const endpoint = attr("api") || new URL("api/event", script.src || win.location.href).href;
  const hashMode = attr("hash") === "true";
  const autoPageviews = attr("auto") !== "false";
  const respectDnt = attr("respect-dnt") === "true";
  // Global Privacy Control is a per-website setting in the dashboard. Browsers that send it ask the server (once,
  // with no visitor data) whether this website honours it, and send nothing until the answer allows it.
  const gpc = (nav as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
  let gpcState: "off" | "checking" | "allowed" | "blocked" = gpc ? "checking" : "off";
  let gpcQueue: (() => void)[] = [];
  const consentMode = attr("consent") === "required";
  let consented = !consentMode;
  const exclude = (attr("exclude") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map(patternRegex);

  let pending: (() => void)[] = [];
  let lastPage: string | null = null;
  // Automated browsers (AI agents, test tools) are reported as agent traffic: page views only, never as visitors.
  const automated = nav.webdriver === true && attr("agents") !== "false";
  /** Runs after each page view (404 detection). */
  let onPage: (() => void) | undefined;

  /** Why nothing should be sent right now, or "" to send. */
  function skipReason(): string {
    try {
      if (win.localStorage.getItem("quiteafew_ignore") === "true") return "opted out (quiteafew_ignore)";
    } catch {
      /* storage unavailable */
    }
    const n = nav;
    if (gpcState === "blocked") return "Global Privacy Control (this website honours it)";
    if (respectDnt && (n.doNotTrack === "1" || (win as unknown as { doNotTrack?: string }).doNotTrack === "1")) return "Do Not Track";
    if (n.webdriver && attr("agents") === "false") return "automated browser (webdriver)";
    if (win.location.protocol === "file:") return "file: URL";
    if (typeof win.fetch !== "function") return "no fetch";
    // With hash routing, `#/admin` routes can be excluded too.
    const paths = hashMode && win.location.hash ? [win.location.pathname, win.location.hash.slice(1), win.location.pathname + win.location.hash] : [win.location.pathname];
    return exclude.some((re) => paths.some((p) => re.test(p))) ? "excluded path" : "";
  }

  function cleanUrl(): string {
    const url = new URL(win.location.href);
    const keep = new URLSearchParams();
    url.searchParams.forEach((v, k) => {
      if (KEEP_PARAMS.test(k)) keep.append(k, v);
    });
    url.search = keep.toString();
    // Hash mode keeps only the route ("#/settings"): same rule as the server's hashRoute(), applied here so tokens or data in
    // the fragment ("#access_token=…", "#/reset?token=…") never leave the browser.
    if (hashMode) {
      let raw = url.hash.slice(1);
      try {
        raw = decodeURI(raw);
      } catch {
        // keep the raw fragment
      }
      const route = raw.split(/[?&#]/, 1)[0] ?? "";
      url.hash = route && !route.includes("=") ? route : "";
    } else {
      url.hash = "";
    }
    return url.href;
  }

  let warned = false;
  let initialReferrer: string | null = doc.referrer || null;
  let sentPrefs = false;

  /** Never throws: tracking must not break the page (it runs inside history.pushState). */
  function send(name: string, options?: TrackOptions, extra?: Record<string, unknown>) {
    let doneCalled = false;
    const done = () => {
      if (doneCalled) return;
      doneCalled = true;
      try {
        options?.callback?.();
      } catch (err) {
        win.setTimeout(() => {
          throw err;
        });
      }
    };
    try {
      const reason = skipReason() || (automated && name !== "pageview" ? "automated browser: only its page views are reported, as agent traffic" : "");
      if (reason) {
        log(`not sending "${name}":`, reason);
        return done();
      }

      const payload: Record<string, unknown> = {
        site,
        name,
        url: cleanUrl(),
        // Only the first page view carries the external referrer; later SPA
        // navigations are internal and must not re-attribute a new visit.
        referrer: initialReferrer,
        width: win.innerWidth,
      };
      if (automated) payload.automated = true;
      // Page views sent in consent mode (only ever after consent) are counted per day, as evidence it's in use.
      if (name === "pageview" && consentMode) payload.cm = true;
      if (name === "pageview") {
        if (!automated && !sentPrefs && attr("preferences") !== "false") payload.prefs = displayPreferences(win);
        sentPrefs = true;
        initialReferrer = null;
      }
      if (hashMode) payload.hash = true;
      if (gpc) payload.gpc = true;
      if (options?.props) payload.props = options.props;
      if (options?.revenue) payload.revenue = options.revenue;
      if (extra) Object.assign(payload, extra);
      try {
        payload.id = win.crypto.randomUUID();
      } catch {
        /* insecure context: the server assigns an ID */
      }
      if (name === "pageview") pvId = payload.id as string | undefined;
      const body = JSON.stringify(payload);

      const fire = () => {
        win
          .fetch(endpoint, {
            method: "POST",
            // text/plain keeps this a "simple" CORS request (no preflight).
            headers: { "Content-Type": "text/plain" },
            body,
            keepalive: true,
            credentials: "omit",
          })
          .then((res) => {
            if (debug) res.text().then((t) => log(`"${name}" → ${res.status}`, t || ""), () => {});
            done();
          }, (err) => {
            log(`"${name}" failed:`, err);
            done();
          });
        // Don't hold up navigation (e.g. outbound-link callbacks) on a slow network.
        win.setTimeout(done, 1000);
      };
      const dispatch = () => {
        if (!consented && extra) return;
        log(`sending "${name}"`, payload);
        if (consented) fire();
        else {
          log("waiting for consent");
          if (pending.length < 30) pending.push(fire);
        }
      };
      if (gpcState === "checking") {
        // Engagement reports aren't worth holding; events wait (callbacks run now, so navigation isn't held up).
        if (!extra && gpcQueue.length < 30) gpcQueue.push(dispatch);
        log(`"${name}" waits for this website's Global Privacy Control setting`);
        return done();
      }
      dispatch();
      if (!consented) done();
    } catch (err) {
      if (!warned) {
        warned = true;
        win.console?.warn("[quiteafew] event not sent:", err);
      }
      done();
    }
  }

  // Engagement: deepest scroll position and foreground time for the current page view.
  const engagement = attr("engagement") !== "false";
  let pvId: string | undefined;
  let maxScroll = 0;
  let sentScroll = 0;
  let engaged = 0;
  const active = () => doc.visibilityState === "visible" && doc.hasFocus();
  let since = active() ? Date.now() : 0;
  function tick() {
    const now = Date.now();
    if (since) engaged += now - since;
    since = active() ? now : 0;
  }
  function depth() {
    const el = doc.documentElement;
    const h = Math.max(el.scrollHeight, doc.body ? doc.body.scrollHeight : 0);
    const d = h > 0 ? Math.round(((win.scrollY + win.innerHeight) / h) * 100) : 100;
    if (d > maxScroll) maxScroll = Math.min(d, 100);
  }
  // Web Vitals and page weight, reported with engagement. LCP, FCP and TTFB belong to the page load (first page
  // view); CLS, INP and bytes start again with each single-page-app navigation.
  type Entry = PerformanceEntry & { value?: number; hadRecentInput?: boolean; interactionId?: number; transferSize?: number; activationStart?: number; scripts?: { duration: number; sourceURL: string }[] };
  const vitalsOn = engagement && attr("vitals") !== "false" && typeof win.PerformanceObserver === "function";
  const perf = win.performance;
  let vitals: Record<string, number | string> = {};
  let sentVitals = "";
  let views = 0;
  let resStart = 0;
  let lcpDone = false;
  let clsWin = 0;
  let clsStart = 0;
  let clsLast = 0;
  let worst: Entry | null = null;
  let loafs: Entry[] = [];
  const entries = (type: string) => {
    try {
      return perf.getEntriesByType(type) as Entry[];
    } catch {
      return [];
    }
  };
  const navEntry = () => entries("navigation")[0];
  const sinceActivation = (t: number) => Math.max(0, Math.round(t - (navEntry()?.activationStart || 0)));
  const observe = (type: string, cb: (es: Entry[]) => void, opts: Record<string, unknown> = {}) => {
    try {
      new win.PerformanceObserver((l) => cb(l.getEntries() as Entry[])).observe({ type, buffered: true, ...opts } as PerformanceObserverInit);
    } catch {
      /* not supported by this browser */
    }
  };
  if (vitalsOn) {
    observe("largest-contentful-paint", (es) => {
      if (views <= 1 && !lcpDone && es.length) vitals.lcp = sinceActivation(es[es.length - 1]!.startTime);
    });
    observe("paint", (es) =>
      es.forEach((e) => {
        if (views <= 1 && e.name === "first-contentful-paint") vitals.fcp = sinceActivation(e.startTime);
      }),
    );
    observe("layout-shift", (es) =>
      es.forEach((e) => {
        if (e.hadRecentInput) return;
        // Session windows: shifts less than 1 s apart, at most 5 s long; CLS is the worst window.
        if (clsWin && e.startTime - clsLast < 1000 && e.startTime - clsStart < 5000) clsWin += e.value!;
        else {
          clsWin = e.value!;
          clsStart = e.startTime;
        }
        clsLast = e.startTime;
        if (clsWin > ((vitals.cls as number) || 0)) vitals.cls = Math.round(clsWin * 10000) / 10000;
      }),
    );
    // INP: the slowest interaction (for typical numbers of interactions per page, the 98th percentile is the worst).
    observe(
      "event",
      (es) =>
        es.forEach((e) => {
          if (e.interactionId && e.duration > (worst?.duration ?? 0)) worst = e;
        }),
      { durationThreshold: 40 },
    );
    observe("long-animation-frame", (es) => (loafs = loafs.concat(es).slice(-30)));
    const stopLcp = () => (lcpDone = true);
    win.addEventListener("keydown", stopLcp, { once: true, capture: true });
    win.addEventListener("pointerdown", stopLcp, { once: true, capture: true });
  }
  /** The script that kept the slowest interaction waiting longest (origin + path), if the browser can tell. */
  function blame(): string | undefined {
    const w = worst;
    if (!w) return;
    let best: { duration: number; sourceURL: string } | undefined;
    for (const f of loafs) {
      if (f.startTime > w.startTime + w.duration || f.startTime + f.duration < w.startTime) continue;
      for (const s of f.scripts ?? []) if (!best || s.duration > best.duration) best = s;
    }
    if (!best) return;
    try {
      const u = new URL(best.sourceURL);
      return u.origin + u.pathname;
    } catch {
      return "inline";
    }
  }
  function measure() {
    if (!vitalsOn) return;
    if (views <= 1) {
      const nav = navEntry();
      if (nav && "responseStart" in nav) vitals.ttfb = sinceActivation((nav as PerformanceNavigationTiming).responseStart);
    }
    if (worst) vitals.inp = Math.round(worst.duration);
    const script = blame();
    if (script) vitals.inps = script;
    const res = entries("resource");
    let bytes = views <= 1 ? navEntry()?.transferSize || 0 : 0;
    for (let i = resStart; i < res.length; i++) bytes += res[i]!.transferSize || 0;
    if (bytes) vitals.bytes = bytes;
  }

  function report() {
    if (!engagement) return;
    tick();
    measure();
    const v = JSON.stringify(vitals);
    if (pvId && (engaged >= 1000 || maxScroll > sentScroll || (vitalsOn && v !== sentVitals && v !== "{}"))) {
      send("engagement", undefined, { engagement: { pageview: pvId, scroll: maxScroll, time: engaged, ...(v !== "{}" ? { vitals } : {}) } });
      engaged = 0;
      sentScroll = maxScroll;
      sentVitals = v;
    }
  }

  function pageview() {
    const page = win.location.pathname + (hashMode ? win.location.hash : "");
    if (page === lastPage) return;
    lastPage = page;
    report();
    pvId = undefined;
    maxScroll = sentScroll = engaged = 0;
    if (++views > 1) {
      // A new page in a single-page app: interaction and layout measurements start again.
      vitals = {};
      sentVitals = "";
      worst = null;
      loafs = [];
      clsWin = 0;
      resStart = entries("resource").length;
    }
    send("pageview");
    depth();
    onPage?.();
  }

  const track = ((name: string, options?: TrackOptions) => send(name, options)) as Tracker;
  track.track = track;
  track.pageview = () => {
    lastPage = null;
    pageview();
  };
  // Opting out (objecting): a choice the visitor makes on this site, kept in this browser only.
  const store = (v: string | null) => {
    try {
      if (v) win.localStorage.setItem("quiteafew_ignore", v);
      else win.localStorage.removeItem("quiteafew_ignore");
    } catch {
      /* storage unavailable */
    }
  };
  track.status = () => {
    if (gpcState === "blocked") return "gpc";
    try {
      if (win.localStorage.getItem("quiteafew_ignore") === "true") return "opted-out";
    } catch {
      /* storage unavailable */
    }
    return "counted";
  };
  track.optOut = () => {
    store("true");
    render();
  };
  track.optIn = () => {
    store(null);
    render();
  };
  /**
   * Privacy controls the site can place anywhere: <span data-quiteafew-status></span> shows whether this browser is
   * counted (and that a Global Privacy Control signal was honoured), <button data-quiteafew-opt-out></button> toggles.
   */
  function render() {
    const s = track.status();
    doc.querySelectorAll("[data-quiteafew-status]").forEach((el) => {
      el.textContent =
        s === "gpc"
          ? "Opt-out request honored: your browser's Global Privacy Control signal is respected, so your visits aren't counted here."
          : s === "opted-out"
            ? "You've opted out: your visits to this site aren't counted."
            : "Your visits are counted anonymously, without cookies.";
    });
    doc.querySelectorAll("[data-quiteafew-opt-out]").forEach((el) => {
      (el as HTMLButtonElement).disabled = s === "gpc";
      el.textContent = s === "counted" ? "Don't count my visits" : s === "gpc" ? "Not counted (Global Privacy Control)" : "Count my visits again";
    });
  }

  track.consent = (granted: boolean) => {
    consented = granted;
    const queued = pending;
    pending = [];
    if (granted) queued.forEach((f) => f());
  };

  log("ready", { site, endpoint, autoPageviews, hashMode, consentRequired: !consented, globalPrivacyControl: gpc });

  if (gpcState === "checking") {
    const settled = (allowed: boolean) => {
      gpcState = allowed ? "allowed" : "blocked";
      render();
      log(allowed ? "this website doesn't honour Global Privacy Control: sending" : "this website honours Global Privacy Control: sending nothing");
      const queued = gpcQueue;
      gpcQueue = [];
      if (allowed) queued.forEach((f) => f());
    };
    try {
      win
        .fetch(new URL("config?site=" + encodeURIComponent(site), endpoint).href, { credentials: "omit" })
        .then((res) => (res.ok ? res.json() : null))
        // Fail closed: anything but an explicit "no" honours the signal.
        .then((c: { respectGpc?: unknown } | null) => settled(!!c && c.respectGpc === false), () => settled(false));
    } catch {
      settled(false);
    }
  }

  // Calls made before the script loaded, through the stub:
  //   window.quiteafew = window.quiteafew || function () { (quiteafew.q = quiteafew.q || []).push(arguments) };
  //   quiteafew.consent = quiteafew.consent || function (g) { quiteafew.c = g };
  const queued = existing?.q;
  if (typeof existing?.c === "boolean") track.consent(existing.c);
  (win as unknown as { quiteafew: Tracker }).quiteafew = track;

  // Declarative click events: <button data-quiteafew-event="Signup" data-quiteafew-prop-plan="pro">
  doc.addEventListener(
    "click",
    (e) => {
      if ((e.target as Element | null)?.closest?.("[data-quiteafew-opt-out]")) {
        if (track.status() === "counted") track.optOut();
        else if (track.status() === "opted-out") track.optIn();
        return;
      }
      const el = (e.target as Element | null)?.closest?.("[data-quiteafew-event]");
      if (!el) return;
      const props: Props = {};
      for (const a of Array.from(el.attributes)) {
        const m = a.name.match(/^data-quiteafew-prop-(.+)$/);
        if (m) props[m[1]!] = a.value;
      }
      track(el.getAttribute("data-quiteafew-event")!, { props });
    },
    true,
  );

  // Automatic events. keepalive requests survive navigation, so links are never delayed.
  const auto = " " + attr("track") + " ";
  const outbound = auto.includes(" outbound ");
  const downloads = auto.includes(" downloads ");
  const contact = auto.includes(" contact ");
  const onLink = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || (e.type === "auxclick" && e.button !== 1)) return;
    if (contact && (a.protocol === "mailto:" || a.protocol === "tel:")) {
      track(a.protocol === "tel:" ? "Phone Link: Click" : "Email Link: Click", { props: { path: win.location.pathname } });
      return;
    }
    if (!/^https?:$/.test(a.protocol)) return;
    const props = { url: a.origin + a.pathname };
    if (downloads && (DOWNLOAD.test(a.pathname) || a.hasAttribute("download"))) track("File Download", { props });
    else if (outbound && a.host !== win.location.host) track("Outbound Link: Click", { props });
  };
  if (outbound || downloads || contact) {
    doc.addEventListener("click", onLink, true);
    doc.addEventListener("auxclick", onLink, true);
  }
  // Counted when the browser accepts the submission (invalid forms don't fire "submit"),
  // including forms that a framework then handles with JavaScript.
  if (auto.includes(" forms ")) {
    doc.addEventListener("submit", () => track("Form: Submission", { props: { path: win.location.pathname } }), true);
  }

  // Not-found pages: frameworks often set the title after rendering, so look once things have settled.
  if (auto.includes(" 404 ")) {
    onPage = () => {
      const page = lastPage;
      win.setTimeout(() => {
        if (page !== lastPage) return;
        if (doc.querySelector('meta[name="quiteafew-404"]') || /\b404\b|not found/i.test(doc.title)) {
          track("404", { props: { path: win.location.pathname } });
        }
      }, 500);
    };
  }

  if (engagement) {
    win.addEventListener("scroll", depth, { passive: true });
    win.addEventListener("focus", tick);
    win.addEventListener("blur", tick);
    win.addEventListener("pagehide", report);
    doc.addEventListener("visibilitychange", () => (doc.visibilityState === "hidden" ? report() : tick()));
  }

  if (autoPageviews) {
    const history = win.history;
    const origPush = history.pushState;
    history.pushState = function (...args: Parameters<History["pushState"]>) {
      origPush.apply(this, args);
      pageview();
    };
    win.addEventListener("popstate", pageview);
    if (hashMode) win.addEventListener("hashchange", pageview);

    // Prerendered pages (Chrome prerenders likely clicks, e.g. top Google results) count only once someone actually
    // opens them. Activation fires "prerenderingchange"; the legacy "prerender" visibility state ends with a
    // visibilitychange. Listen for both, and send once.
    const isPrerendering = () => (doc as Document & { prerendering?: boolean }).prerendering === true || (doc.visibilityState as string) === "prerender";
    if (isPrerendering()) {
      let activated = false;
      const activate = () => {
        if (activated || isPrerendering() || doc.visibilityState === "hidden") return;
        activated = true;
        pageview();
      };
      doc.addEventListener("prerenderingchange", activate);
      doc.addEventListener("visibilitychange", activate);
    } else {
      pageview();
    }
  }
  render();
  queued?.forEach((args) => {
    const a = Array.prototype.slice.call(args) as [string, TrackOptions?];
    track(a[0], a[1]);
  });
  return track;
}
