import { init } from "./tracker";

// document.currentScript is null when a loader evaluates the script indirectly;
// fall back to the tag that carries data-site.
init(
  (document.currentScript as HTMLScriptElement | null) ??
    document.querySelector<HTMLScriptElement>('script[data-site][src*="script.js"]'),
);
