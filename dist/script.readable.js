"use strict";
(() => {
  function patternRegex(pattern) {
    const tokenize = (pat) => {
      const t2 = [];
      for (let i = 0; i < pat.length; i++) {
        if (pat[i] === "*") {
          if (pat[i + 1] === "*") {
            while (pat[i + 1] === "*") i++;
            if (t2[t2.length - 1] !== "**") t2.push("**");
          } else if (t2[t2.length - 1] !== "*" && t2[t2.length - 1] !== "**") {
            t2.push("*");
          }
        } else {
          t2.push(pat.charCodeAt(i));
        }
      }
      return t2;
    };
    const run = (tokens, s) => {
      const n = s.length;
      let dp = new Uint8Array(n + 1);
      dp[0] = 1;
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        const next = new Uint8Array(n + 1);
        if (tok === "**") {
          next[0] = dp[0];
          for (let j = 1; j <= n; j++) next[j] = dp[j] | next[j - 1];
        } else if (tok === "*") {
          next[0] = dp[0];
          for (let j = 1; j <= n; j++) next[j] = dp[j] | (s.charCodeAt(j - 1) !== 47 ? next[j - 1] : 0);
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
      return { test: (s) => run(a, s) || run(b, s) };
    }
    const t = tokenize(p);
    return { test: (s) => run(t, s) };
  }
  var DOWNLOAD = /\.(pdf|xlsx?|docx?|pptx?|csv|txt|zip|t?gz|rar|7z|dmg|exe|msi|pkg|deb|apk|iso|mp3|mp4|mov|epub)$/i;
  var KEEP_PARAMS = /^(utm_(source|medium|campaign|content|term)|ref|source)$/;
  function displayPreferences(win = window) {
    const doc = win.document;
    const mq = (q) => {
      try {
        return win.matchMedia(q).matches;
      } catch (e) {
        return false;
      }
    };
    const p = [];
    const queries = {
      rm: "(prefers-reduced-motion: reduce)",
      fc: "(forced-colors: active)",
      mc: "(prefers-contrast: more)",
      dk: "(prefers-color-scheme: dark)",
      rt: "(prefers-reduced-transparency: reduce)",
      ic: "(inverted-colors: inverted)"
    };
    for (const code in queries) if (mq(queries[code])) p.push(code);
    try {
      const d = doc.createElement("div");
      d.style.cssText = "position:absolute;visibility:hidden;font-size:medium";
      doc.body.appendChild(d);
      if (parseFloat(win.getComputedStyle(d).fontSize) > 16) p.push("lt");
      d.remove();
    } catch (e) {
    }
    return p.join(",");
  }
  function init(script, win = window) {
    var _a2;
    if (!script) return;
    const doc = win.document;
    const nav = win.navigator;
    const attr = (name) => script.getAttribute("data-" + name);
    const existing = win.quiteafew;
    if (existing && typeof existing.pageview === "function") return existing;
    let debug = attr("debug") === "true";
    try {
      if (win.localStorage.getItem("quiteafew_debug") === "true") debug = true;
    } catch (e) {
    }
    const log = (...args) => {
      var _a3, _b;
      if (debug) (_b = (_a3 = win.console) == null ? void 0 : _a3.info) == null ? void 0 : _b.call(_a3, "[quiteafew]", ...args);
    };
    const site = attr("site");
    if (!site) {
      (_a2 = win.console) == null ? void 0 : _a2.warn("[quiteafew] Missing data-site attribute");
      return;
    }
    const endpoint = attr("api") || new URL("api/event", script.src || win.location.href).href;
    const hashMode = attr("hash") === "true";
    const autoPageviews = attr("auto") !== "false";
    const respectDnt = attr("respect-dnt") === "true";
    const gpc = nav.globalPrivacyControl === true;
    let gpcState = gpc ? "checking" : "off";
    let gpcQueue = [];
    const consentMode = attr("consent") === "required";
    let consented = !consentMode;
    const exclude = (attr("exclude") || "").split(",").map((s) => s.trim()).filter(Boolean).map(patternRegex);
    let pending = [];
    let lastPage = null;
    const automated = nav.webdriver === true && attr("agents") !== "false";
    let onPage;
    function skipReason() {
      try {
        if (win.localStorage.getItem("quiteafew_ignore") === "true") return "opted out (quiteafew_ignore)";
      } catch (e) {
      }
      const n = nav;
      if (gpcState === "blocked") return "Global Privacy Control (this website honours it)";
      if (respectDnt && (n.doNotTrack === "1" || win.doNotTrack === "1")) return "Do Not Track";
      if (n.webdriver && attr("agents") === "false") return "automated browser (webdriver)";
      if (win.location.protocol === "file:") return "file: URL";
      if (typeof win.fetch !== "function") return "no fetch";
      const paths = hashMode && win.location.hash ? [win.location.pathname, win.location.hash.slice(1), win.location.pathname + win.location.hash] : [win.location.pathname];
      return exclude.some((re) => paths.some((p) => re.test(p))) ? "excluded path" : "";
    }
    function cleanUrl() {
      var _a3;
      const url = new URL(win.location.href);
      const keep = new URLSearchParams();
      url.searchParams.forEach((v, k) => {
        if (KEEP_PARAMS.test(k)) keep.append(k, v);
      });
      url.search = keep.toString();
      if (hashMode) {
        let raw = url.hash.slice(1);
        try {
          raw = decodeURI(raw);
        } catch (e) {
        }
        const route = (_a3 = raw.split(/[?&#]/, 1)[0]) != null ? _a3 : "";
        url.hash = route && !route.includes("=") ? route : "";
      } else {
        url.hash = "";
      }
      return url.href;
    }
    let warned = false;
    let initialReferrer = doc.referrer || null;
    let sentPrefs = false;
    function send(name, options, extra) {
      var _a3;
      let doneCalled = false;
      const done = () => {
        var _a4;
        if (doneCalled) return;
        doneCalled = true;
        try {
          (_a4 = options == null ? void 0 : options.callback) == null ? void 0 : _a4.call(options);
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
        const payload = {
          site,
          name,
          url: cleanUrl(),
          referrer: initialReferrer,
          width: win.innerWidth
        };
        if (automated) payload.automated = true;
        if (name === "pageview" && consentMode) payload.cm = true;
        if (name === "pageview") {
          if (!automated && !sentPrefs && attr("preferences") !== "false") payload.prefs = displayPreferences(win);
          sentPrefs = true;
          initialReferrer = null;
        }
        if (hashMode) payload.hash = true;
        if (gpc) payload.gpc = true;
        if (options == null ? void 0 : options.props) payload.props = options.props;
        if (options == null ? void 0 : options.revenue) payload.revenue = options.revenue;
        if (extra) Object.assign(payload, extra);
        try {
          payload.id = win.crypto.randomUUID();
        } catch (e) {
        }
        if (name === "pageview") pvId = payload.id;
        const body = JSON.stringify(payload);
        const fire = () => {
          win.fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "text/plain" },
            body,
            keepalive: true,
            credentials: "omit"
          }).then((res) => {
            if (debug) res.text().then((t) => log(`"${name}" \u2192 ${res.status}`, t || ""), () => {
            });
            done();
          }, (err) => {
            log(`"${name}" failed:`, err);
            done();
          });
          win.setTimeout(done, 1e3);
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
          if (!extra && gpcQueue.length < 30) gpcQueue.push(dispatch);
          log(`"${name}" waits for this website's Global Privacy Control setting`);
          return done();
        }
        dispatch();
        if (!consented) done();
      } catch (err) {
        if (!warned) {
          warned = true;
          (_a3 = win.console) == null ? void 0 : _a3.warn("[quiteafew] event not sent:", err);
        }
        done();
      }
    }
    const engagement = attr("engagement") !== "false";
    let pvId;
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
      const d = h > 0 ? Math.round((win.scrollY + win.innerHeight) / h * 100) : 100;
      if (d > maxScroll) maxScroll = Math.min(d, 100);
    }
    const vitalsOn = engagement && attr("vitals") !== "false" && typeof win.PerformanceObserver === "function";
    const perf = win.performance;
    let vitals = {};
    let sentVitals = "";
    let views = 0;
    let resStart = 0;
    let lcpDone = false;
    let clsWin = 0;
    let clsStart = 0;
    let clsLast = 0;
    let worst = null;
    let loafs = [];
    const entries = (type) => {
      try {
        return perf.getEntriesByType(type);
      } catch (e) {
        return [];
      }
    };
    const navEntry = () => entries("navigation")[0];
    const sinceActivation = (t) => {
      var _a3;
      return Math.max(0, Math.round(t - (((_a3 = navEntry()) == null ? void 0 : _a3.activationStart) || 0)));
    };
    const observe = (type, cb, opts = {}) => {
      try {
        new win.PerformanceObserver((l) => cb(l.getEntries())).observe({ type, buffered: true, ...opts });
      } catch (e) {
      }
    };
    if (vitalsOn) {
      observe("largest-contentful-paint", (es) => {
        if (views <= 1 && !lcpDone && es.length) vitals.lcp = sinceActivation(es[es.length - 1].startTime);
      });
      observe(
        "paint",
        (es) => es.forEach((e) => {
          if (views <= 1 && e.name === "first-contentful-paint") vitals.fcp = sinceActivation(e.startTime);
        })
      );
      observe(
        "layout-shift",
        (es) => es.forEach((e) => {
          if (e.hadRecentInput) return;
          if (clsWin && e.startTime - clsLast < 1e3 && e.startTime - clsStart < 5e3) clsWin += e.value;
          else {
            clsWin = e.value;
            clsStart = e.startTime;
          }
          clsLast = e.startTime;
          if (clsWin > (vitals.cls || 0)) vitals.cls = Math.round(clsWin * 1e4) / 1e4;
        })
      );
      observe(
        "event",
        (es) => es.forEach((e) => {
          var _a3;
          if (e.interactionId && e.duration > ((_a3 = worst == null ? void 0 : worst.duration) != null ? _a3 : 0)) worst = e;
        }),
        { durationThreshold: 40 }
      );
      observe("long-animation-frame", (es) => loafs = loafs.concat(es).slice(-30));
      const stopLcp = () => lcpDone = true;
      win.addEventListener("keydown", stopLcp, { once: true, capture: true });
      win.addEventListener("pointerdown", stopLcp, { once: true, capture: true });
    }
    function blame() {
      var _a3;
      const w = worst;
      if (!w) return;
      let best;
      for (const f of loafs) {
        if (f.startTime > w.startTime + w.duration || f.startTime + f.duration < w.startTime) continue;
        for (const s of (_a3 = f.scripts) != null ? _a3 : []) if (!best || s.duration > best.duration) best = s;
      }
      if (!best) return;
      try {
        const u = new URL(best.sourceURL);
        return u.origin + u.pathname;
      } catch (e) {
        return "inline";
      }
    }
    function measure() {
      var _a3;
      if (!vitalsOn) return;
      if (views <= 1) {
        const nav2 = navEntry();
        if (nav2 && "responseStart" in nav2) vitals.ttfb = sinceActivation(nav2.responseStart);
      }
      if (worst) vitals.inp = Math.round(worst.duration);
      const script2 = blame();
      if (script2) vitals.inps = script2;
      const res = entries("resource");
      let bytes = views <= 1 ? ((_a3 = navEntry()) == null ? void 0 : _a3.transferSize) || 0 : 0;
      for (let i = resStart; i < res.length; i++) bytes += res[i].transferSize || 0;
      if (bytes) vitals.bytes = bytes;
    }
    function report() {
      if (!engagement) return;
      tick();
      measure();
      const v = JSON.stringify(vitals);
      if (pvId && (engaged >= 1e3 || maxScroll > sentScroll || vitalsOn && v !== sentVitals && v !== "{}")) {
        send("engagement", void 0, { engagement: { pageview: pvId, scroll: maxScroll, time: engaged, ...v !== "{}" ? { vitals } : {} } });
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
      pvId = void 0;
      maxScroll = sentScroll = engaged = 0;
      if (++views > 1) {
        vitals = {};
        sentVitals = "";
        worst = null;
        loafs = [];
        clsWin = 0;
        resStart = entries("resource").length;
      }
      send("pageview");
      depth();
      onPage == null ? void 0 : onPage();
    }
    const track = ((name, options) => send(name, options));
    track.track = track;
    track.pageview = () => {
      lastPage = null;
      pageview();
    };
    const store = (v) => {
      try {
        if (v) win.localStorage.setItem("quiteafew_ignore", v);
        else win.localStorage.removeItem("quiteafew_ignore");
      } catch (e) {
      }
    };
    track.status = () => {
      if (gpcState === "blocked") return "gpc";
      try {
        if (win.localStorage.getItem("quiteafew_ignore") === "true") return "opted-out";
      } catch (e) {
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
    function render() {
      const s = track.status();
      doc.querySelectorAll("[data-quiteafew-status]").forEach((el) => {
        el.textContent = s === "gpc" ? "Opt-out request honored: your browser's Global Privacy Control signal is respected, so your visits aren't counted here." : s === "opted-out" ? "You've opted out: your visits to this site aren't counted." : "Your visits are counted anonymously, without cookies.";
      });
      doc.querySelectorAll("[data-quiteafew-opt-out]").forEach((el) => {
        el.disabled = s === "gpc";
        el.textContent = s === "counted" ? "Don't count my visits" : s === "gpc" ? "Not counted (Global Privacy Control)" : "Count my visits again";
      });
    }
    track.consent = (granted) => {
      consented = granted;
      const queued2 = pending;
      pending = [];
      if (granted) queued2.forEach((f) => f());
    };
    log("ready", { site, endpoint, autoPageviews, hashMode, consentRequired: !consented, globalPrivacyControl: gpc });
    if (gpcState === "checking") {
      const settled = (allowed) => {
        gpcState = allowed ? "allowed" : "blocked";
        render();
        log(allowed ? "this website doesn't honour Global Privacy Control: sending" : "this website honours Global Privacy Control: sending nothing");
        const queued2 = gpcQueue;
        gpcQueue = [];
        if (allowed) queued2.forEach((f) => f());
      };
      try {
        win.fetch(new URL("config?site=" + encodeURIComponent(site), endpoint).href, { credentials: "omit" }).then((res) => res.ok ? res.json() : null).then((c) => settled(!!c && c.respectGpc === false), () => settled(false));
      } catch (e) {
        settled(false);
      }
    }
    const queued = existing == null ? void 0 : existing.q;
    if (typeof (existing == null ? void 0 : existing.c) === "boolean") track.consent(existing.c);
    win.quiteafew = track;
    doc.addEventListener(
      "click",
      (e) => {
        var _a3, _b, _c, _d;
        if ((_b = (_a3 = e.target) == null ? void 0 : _a3.closest) == null ? void 0 : _b.call(_a3, "[data-quiteafew-opt-out]")) {
          if (track.status() === "counted") track.optOut();
          else if (track.status() === "opted-out") track.optIn();
          return;
        }
        const el = (_d = (_c = e.target) == null ? void 0 : _c.closest) == null ? void 0 : _d.call(_c, "[data-quiteafew-event]");
        if (!el) return;
        const props = {};
        for (const a of Array.from(el.attributes)) {
          const m = a.name.match(/^data-quiteafew-prop-(.+)$/);
          if (m) props[m[1]] = a.value;
        }
        track(el.getAttribute("data-quiteafew-event"), { props });
      },
      true
    );
    const auto = " " + attr("track") + " ";
    const outbound = auto.includes(" outbound ");
    const downloads = auto.includes(" downloads ");
    const contact = auto.includes(" contact ");
    const onLink = (e) => {
      var _a3, _b;
      const a = (_b = (_a3 = e.target) == null ? void 0 : _a3.closest) == null ? void 0 : _b.call(_a3, "a[href]");
      if (!a || e.type === "auxclick" && e.button !== 1) return;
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
    if (auto.includes(" forms ")) {
      doc.addEventListener("submit", () => track("Form: Submission", { props: { path: win.location.pathname } }), true);
    }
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
      doc.addEventListener("visibilitychange", () => doc.visibilityState === "hidden" ? report() : tick());
    }
    if (autoPageviews) {
      const history = win.history;
      const origPush = history.pushState;
      history.pushState = function(...args) {
        origPush.apply(this, args);
        pageview();
      };
      win.addEventListener("popstate", pageview);
      if (hashMode) win.addEventListener("hashchange", pageview);
      const isPrerendering = () => doc.prerendering === true || doc.visibilityState === "prerender";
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
    queued == null ? void 0 : queued.forEach((args) => {
      const a = Array.prototype.slice.call(args);
      track(a[0], a[1]);
    });
    return track;
  }

  var _a;
  init(
    (_a = document.currentScript) != null ? _a : document.querySelector('script[data-site][src*="script.js"]')
  );
})();
