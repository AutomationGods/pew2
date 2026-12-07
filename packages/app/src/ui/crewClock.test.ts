import { expect, test } from "bun:test";
import { crewClock } from "./crewClock";

test("the crew clock is off when nothing live shows or the app is hidden", () => {
  expect(crewClock({ showingLive: false, appActive: true, reduced: false })).toBe("off");
  expect(crewClock({ showingLive: true, appActive: false, reduced: false })).toBe("off");
  expect(crewClock({ showingLive: true, appActive: false, reduced: true })).toBe("off");
});

test("it ticks on screen, and only takes a reading with reduced motion", () => {
  expect(crewClock({ showingLive: true, appActive: true, reduced: false })).toBe("tick");
  expect(crewClock({ showingLive: true, appActive: true, reduced: true })).toBe("snapshot");
});
