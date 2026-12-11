// Typed helpers for Quite a Few's tracking script. They don't load or contain the script: add the tag from your
// website's Installation page, which loads it from your own domain. Calls made before it loads are queued, as with
// the inline stub in the docs, and every helper is a no-op on the server.

function stub() {
  if (typeof window === "undefined") return null;
  const w = window;
  if (!w.quiteafew) {
    const q = function () {
      (q.q = q.q || []).push(arguments);
    };
    q.consent = function (granted) {
      q.c = granted;
    };
    w.quiteafew = q;
  }
  return w.quiteafew;
}

/** Records a custom event, such as track("Signup", { props: { plan: "pro" } }). Never put personal data in it. */
export function track(name, options) {
  stub()?.(name, options);
}

/** Records a page view, for sites that set data-auto="false" on the tag. No-op until the script has loaded. */
export function pageview() {
  stub()?.pageview?.();
}

/** With data-consent="required": call with true when the visitor allows analytics, false if they refuse. */
export function consent(granted) {
  stub()?.consent?.(granted);
}

/** "counted", "opted-out", "gpc" (Global Privacy Control honoured), or null before the script has loaded. */
export function status() {
  const s = stub()?.status;
  return typeof s === "function" ? s() : null;
}

/** Stop counting this browser on this website (remembered in its storage), or count it again. */
export function optOut() {
  stub()?.optOut?.();
}
export function optIn() {
  stub()?.optIn?.();
}
