/**
 * How the crew row's tip keeps a live worker's elapsed time current, kept free
 * of React Native so `bun test` can load it.
 */

/**
 * `off` while nothing live is shown or the app is hidden; `snapshot` (read the
 * clock once, no ticking) with reduced motion; `tick` every second otherwise.
 */
export function crewClock(input: {
  showingLive: boolean;
  appActive: boolean;
  reduced: boolean;
}): "off" | "snapshot" | "tick" {
  if (!input.showingLive || !input.appActive) return "off";
  return input.reduced ? "snapshot" : "tick";
}
