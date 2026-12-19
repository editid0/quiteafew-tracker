import { initFeedback } from "./feedback";

// document.currentScript is null when a loader evaluates the script indirectly; fall back to the tag by name.
initFeedback(
  (document.currentScript as HTMLScriptElement | null) ?? document.querySelector<HTMLScriptElement>('script[src*="feedback.js"]'),
);
