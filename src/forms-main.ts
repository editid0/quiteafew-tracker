import { initForms } from "./forms";

// document.currentScript is null when a loader evaluates the script indirectly;
// fall back to the tag that loaded forms.js.
initForms(
  (document.currentScript as HTMLScriptElement | null) ??
    document.querySelector<HTMLScriptElement>('script[src*="forms.js"]'),
);
