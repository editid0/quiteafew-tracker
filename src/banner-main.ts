import { initBanner } from "./banner";

// document.currentScript is null when a loader evaluates the script indirectly; fall back to the tag by name.
initBanner(
  (document.currentScript as HTMLScriptElement | null) ?? document.querySelector<HTMLScriptElement>('script[src*="banner.js"]'),
);
