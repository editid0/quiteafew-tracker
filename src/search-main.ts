import { initSearch } from "./search";

// document.currentScript is null when a loader evaluates the script indirectly;
// fall back to the tag that loaded search.js.
initSearch(
  (document.currentScript as HTMLScriptElement | null) ??
    document.querySelector<HTMLScriptElement>('script[src*="search.js"]'),
);
