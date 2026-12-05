import { describe, expect, test } from "bun:test";
import {
  composerSelectors,
  conversationView,
  distinctMode,
  isWorking,
  pickActive,
  STATUS_BAR_STYLE,
  threadTopFor,
} from "./screenPolicy";
import type { ConfigOption, Provider, Session, Turn } from "./daemonTypes";

const provider = (id: string, available = true) =>
  ({ id, name: id, available }) as unknown as Provider;
const session = (id: string, title: string) => ({ id, title }) as unknown as Session;
const option = (id: string, value = "v", name = id): ConfigOption => ({
  id,
  name,
  type: "select",
  currentValue: value,
  options: [{ value, name: `${id}-${value}` }],
});

describe("pickActive", () => {
  test("prefers the resolved agent, then the first available one", () => {
    const list = [provider("a", false), provider("b"), provider("c")];
    expect(pickActive(list, "c")?.id).toBe("c");
    expect(pickActive(list, "gone")?.id).toBe("b");
    expect(pickActive([provider("a", false)], undefined)).toBeUndefined();
  });
});

describe("conversationView", () => {
  const base = {
    launchingGoal: undefined,
    startingRow: undefined,
    sessionId: undefined,
    turnCount: 0,
    restoreTitle: undefined,
    restoring: false,
    sessions: [session("s1", "First")],
    threadKey: "new",
  };

  test("home with nothing open", () => {
    expect(conversationView(base)).toEqual({
      launchTitle: undefined,
      launching: false,
      inThread: false,
      sessionTitle: "New conversation",
    });
  });

  test("a launched goal opens its thread under the goal's name", () => {
    const view = conversationView({ ...base, launchingGoal: "Ship it" });
    expect(view).toMatchObject({ launching: true, inThread: true, sessionTitle: "Ship it" });
    expect(conversationView({ ...base, launchingGoal: "Ship it", turnCount: 2 }).launching).toBe(
      false,
    );
    expect(conversationView({ ...base, launchingGoal: "Ship it", restoring: true }).launching).toBe(
      false,
    );
  });

  test("a starting row launches only before the daemon assigns an id", () => {
    const startingRow = session("p", "Draft");
    expect(conversationView({ ...base, startingRow })).toMatchObject({
      launching: true,
      sessionTitle: "Draft",
    });
    const named = conversationView({ ...base, startingRow, sessionId: "s9" });
    expect(named).toMatchObject({ launching: false, inThread: true, sessionTitle: "Draft" });
  });

  test("the title prefers a restore, then the open session or thread key", () => {
    expect(conversationView({ ...base, restoreTitle: "Old", turnCount: 1 }).sessionTitle).toBe(
      "Old",
    );
    expect(conversationView({ ...base, sessionId: "s1", turnCount: 1 }).sessionTitle).toBe("First");
    expect(conversationView({ ...base, threadKey: "s1", turnCount: 1 }).sessionTitle).toBe("First");
  });
});

describe("isWorking", () => {
  const agent = (text: string) => [{ id: "t", role: "agent", text }] as unknown as Turn[];
  const base = { turns: [] as Turn[], busy: true, loadingSession: false, toolRunning: false };
  test("only while busy and not loading", () => {
    expect(isWorking(base)).toBe(true);
    expect(isWorking({ ...base, busy: false })).toBe(false);
    expect(isWorking({ ...base, loadingSession: true })).toBe(false);
  });
  test("stops once the answer streams, unless a tool runs again", () => {
    expect(isWorking({ ...base, turns: agent("hi") })).toBe(false);
    expect(isWorking({ ...base, turns: agent("  ") })).toBe(true);
    expect(isWorking({ ...base, turns: agent("hi"), toolRunning: true })).toBe(true);
  });
});

describe("small rules", () => {
  test("a mode that is the model selector is dropped", () => {
    const model = option("m");
    expect(distinctMode(model, model)).toBeUndefined();
    expect(distinctMode(model, undefined)).toBeUndefined();
    expect(distinctMode(model, option("mode"))?.id).toBe("mode");
    expect(distinctMode(undefined, option("mode"))?.id).toBe("mode");
  });
  test("the thread top falls back to the resting nav height", () => {
    expect(threadTopFor(40, 0, 48, 8)).toBe(96);
    expect(threadTopFor(40, 60, 48, 8)).toBe(108);
  });
  test("the status bar contrasts with the scheme", () => {
    expect(STATUS_BAR_STYLE.light).toBe("dark");
    expect(STATUS_BAR_STYLE.dark).toBe("light");
  });
});

describe("composerSelectors", () => {
  const base = {
    model: undefined,
    mode: undefined,
    level: undefined,
    ggAgent: false,
    autopilotOffered: false,
    autopilotOn: false,
    autopilotReviewing: false,
    toggleAutopilot: () => {},
    openPicker: () => {},
  };
  test("no pills when the agent reports nothing", () => {
    expect(composerSelectors(base)).toEqual([]);
  });
  test("model with its level, then mode, then autopilot", () => {
    const opened: string[] = [];
    const pills = composerSelectors({
      ...base,
      model: option("model", "opus"),
      level: option("level", "high"),
      mode: option("mode", "plan", "Mode"),
      autopilotOffered: true,
      autopilotReviewing: true,
      openPicker: (kind) => opened.push(kind),
    });
    expect(pills.map((p) => p.id)).toEqual(["model", "mode", "autopilot"]);
    expect(pills[0]!.label).toBe("Model: model-opus, level-high");
    expect(pills[1]).toMatchObject({ value: "mode-plan", label: "Mode: mode-plan" });
    expect(pills[2]).toMatchObject({ value: "Reviewing…", label: "Autopilot, Ken is reviewing" });
    pills[0]!.onPress({ x: 0, y: 0 });
    pills[1]!.onPress({ x: 0, y: 0 });
    expect(opened).toEqual(["model", "mode"]);
  });
  test("GG agents get no mode pill; autopilot idle reads plainly", () => {
    const pills = composerSelectors({
      ...base,
      mode: option("mode"),
      ggAgent: true,
      autopilotOffered: true,
      autopilotOn: true,
    });
    expect(pills.map((p) => p.id)).toEqual(["autopilot"]);
    expect(pills[0]).toMatchObject({
      value: "Autopilot",
      label: "Autopilot",
      toggle: { on: true },
    });
  });
});
