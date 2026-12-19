import { initMedia } from "./media";

// document.currentScript is null when a loader evaluates the script indirectly;
// fall back to the tag that loaded media.js.
initMedia(
  (document.currentScript as HTMLScriptElement | null) ??
    document.querySelector<HTMLScriptElement>('script[src*="media.js"]'),
);
