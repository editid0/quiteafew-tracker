export type Props = Record<string, string | number | boolean>;
export type TrackOptions = {
  props?: Props;
  /** An amount (number or decimal string) and a 3-letter ISO 4217 currency code. */
  revenue?: { amount: number | string; currency: string };
  /** Runs once the event is sent, or after about a second. Only when the script has loaded. */
  callback?: () => void;
};

export function track(name: string, options?: TrackOptions): void;
export function pageview(): void;
export function consent(granted: boolean): void;
export function status(): "counted" | "opted-out" | "gpc" | null;
export function optOut(): void;
export function optIn(): void;

declare global {
  interface Window {
    quiteafew?: ((name: string, options?: TrackOptions) => void) & {
      pageview?(): void;
      consent?(granted: boolean): void;
      status?(): "counted" | "opted-out" | "gpc";
      optOut?(): void;
      optIn?(): void;
    };
  }
}
