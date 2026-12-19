import { initBadge } from "./badge";

// document.currentScript is null when a loader evaluates the script indirectly; fall back to the tag by name.
initBadge(
  (document.currentScript as HTMLScriptElement | null) ?? document.querySelector<HTMLScriptElement>('script[src*="badge.js"]'),
);
