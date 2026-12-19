import { initExperiments } from "./experiments";

// document.currentScript is null when a loader evaluates the script indirectly;
// fall back to the tag that loaded experiments.js.
initExperiments(
  (document.currentScript as HTMLScriptElement | null) ??
    document.querySelector<HTMLScriptElement>('script[src*="experiments.js"]'),
);
