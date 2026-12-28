import { describe, expect, test } from "bun:test";
import {
  callLabel,
  crewState,
  goalToggle,
  isOffline,
  navAction,
  showsTicker,
  STATUS_DOT,
  tickerNeeds,
} from "./topBarPolicy";

describe("STATUS_DOT", () => {
  test("no dot online, accent while connecting, danger offline", () => {
    expect(STATUS_DOT.online).toBeUndefined();
    expect(STATUS_DOT.connecting).toBe("accent");
    expect(STATUS_DOT.offline).toBe("danger");
  });
});

describe("goalToggle", () => {
  test("a paused goal offers resume, a running one pause", () => {
    expect(goalToggle(true)).toEqual({ label: "Resume goal", glyph: "play", action: "resume" });
    expect(goalToggle(false)).toEqual({ label: "Pause goal", glyph: "pause", action: "pause" });
  });
});

describe("navAction", () => {
  test("goal controls win, then new conversation in a thread, else settings", () => {
    expect(navAction(true, true)).toBe("goal");
    expect(navAction(true, false)).toBe("goal");
    expect(navAction(false, true)).toBe("new");
    expect(navAction(false, false)).toBe("settings");
  });
});

describe("callLabel", () => {
  test("names the conversation only when one is open", () => {
    expect(callLabel("s1")).toBe("Talk to pew2 about this conversation");
    expect(callLabel(undefined)).toBe("Talk to pew2");
    expect(callLabel("")).toBe("Talk to pew2");
  });
});

describe("showsTicker", () => {
  const base = {
    inThread: true,
    restoring: false,
    loadingSession: false,
    turnCount: 3,
    holdingRestore: false,
  };
  test("hidden on home with nothing reopening", () => {
    expect(showsTicker({ ...base, inThread: false })).toBe(false);
  });
  test("shown in a thread, and for a finished restore", () => {
    expect(showsTicker(base)).toBe(true);
    expect(showsTicker({ ...base, inThread: false, restoring: true })).toBe(true);
    expect(showsTicker({ ...base, restoring: true, turnCount: 0 })).toBe(true);
  });
  test("hidden while a reopening chat has no turns or is held", () => {
    const loading = { ...base, restoring: true, loadingSession: true };
    expect(showsTicker({ ...loading, turnCount: 0 })).toBe(false);
    expect(showsTicker({ ...loading, holdingRestore: true })).toBe(false);
    expect(showsTicker(loading)).toBe(true);
  });
  test("loading without a restore target still shows", () => {
    expect(showsTicker({ ...base, loadingSession: true, turnCount: 0 })).toBe(true);
  });
});

describe("tickerNeeds", () => {
  test("an approval names itself, even with an empty title, before a question", () => {
    expect(tickerNeeds({ title: "Run tests" }, true)).toBe("Run tests");
    expect(tickerNeeds({ title: "" }, true)).toBe("");
    expect(tickerNeeds(undefined, true)).toBe("Question");
    expect(tickerNeeds(undefined, false)).toBeUndefined();
  });
});

describe("isOffline", () => {
  test("offline unless online and reachable", () => {
    expect(isOffline("online", undefined)).toBe(false);
    expect(isOffline("online", false)).toBe(false);
    expect(isOffline("online", true)).toBe(true);
    expect(isOffline("connecting", false)).toBe(true);
    expect(isOffline("offline", undefined)).toBe(true);
  });
});

describe("crewState", () => {
  const state = { workers: [] };
  test("only in a goal, with state, and not while reopening", () => {
    expect(crewState(true, state, false)).toBe(state);
    expect(crewState(false, state, false)).toBeUndefined();
    expect(crewState(true, undefined, false)).toBeUndefined();
    expect(crewState(true, state, true)).toBeUndefined();
  });
});
