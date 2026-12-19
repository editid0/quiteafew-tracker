import { initUx } from "./ux";

// document.currentScript is null when a loader evaluates the script indirectly;
// fall back to the tag that loaded ux.js.
initUx(
  (document.currentScript as HTMLScriptElement | null) ??
    document.querySelector<HTMLScriptElement>('script[src*="ux.js"]'),
);
