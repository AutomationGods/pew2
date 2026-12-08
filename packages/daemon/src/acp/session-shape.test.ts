import { describe, expect, test } from "bun:test";
import { MODE_CONFIG_ID, MODEL_CONFIG_ID } from "./connect-types.js";
import {
  buildConfigOptions,
  pickableSessions,
  readCapabilities,
  readGoalMeta,
  readSessionList,
  syntheticConfigMethod,
} from "./session-shape.js";

describe("readCapabilities", () => {
  test("an agent that advertised nothing can do none of it", () => {
    expect(readCapabilities({})).toEqual({
      canLoadSession: false,
      canResumeSession: false,
      promptCapabilities: undefined,
      canListSessions: false,
      ggCapabilities: undefined,
    });
  });
  test("presence, not truthiness, means supported for list and resume", () => {
    const caps = readCapabilities({
      agentCapabilities: {
        loadSession: true,
        sessionCapabilities: { list: {}, resume: {} },
        promptCapabilities: { image: true },
        _meta: { gg: { goals: true } as never },
      },
    });
    expect(caps.canLoadSession).toBe(true);
    expect(caps.canListSessions).toBe(true);
    expect(caps.canResumeSession).toBe(true);
    expect(caps.promptCapabilities).toEqual({ image: true });
    expect(caps.ggCapabilities).toEqual({ goals: true } as never);
  });
  test("a non-object gg block is ignored", () => {
    expect(
      readCapabilities({ agentCapabilities: { _meta: { gg: "yes" as never } } }).ggCapabilities,
    ).toBeUndefined();
  });
});

describe("readGoalMeta", () => {
  test("needs a string id; optional fields only when well-typed", () => {
    expect(readGoalMeta({ sessionId: "s" })).toBeUndefined();
    expect(readGoalMeta({ sessionId: "s", _meta: { gg: { goal: { id: 3 } } } })).toBeUndefined();
    expect(readGoalMeta({ sessionId: "s", _meta: { gg: { goal: { id: "g" } } } })).toEqual({
      id: "g",
      needsKickoff: false,
    });
    expect(
      readGoalMeta({
        sessionId: "s",
        _meta: { gg: { goal: { id: "g", phase: "running", paused: true, needsKickoff: true } } },
      }),
    ).toEqual({ id: "g", phase: "running", paused: true, needsKickoff: true });
    expect(
      readGoalMeta({
        sessionId: "s",
        _meta: { gg: { goal: { id: "g", phase: 1, paused: "no" } } },
      }),
    ).toEqual({ id: "g", needsKickoff: false });
  });
});

describe("buildConfigOptions", () => {
  const modes = {
    currentModeId: "ask",
    availableModes: [
      { id: "ask", name: "Ask" },
      { id: "code", name: "Code", description: "Edits" },
    ],
  };
  test("legacy modes become a Mode selector", () => {
    expect(buildConfigOptions({ sessionId: "s", modes })).toEqual([
      {
        id: MODE_CONFIG_ID,
        name: "Mode",
        category: "mode",
        type: "select",
        currentValue: "ask",
        options: [
          { value: "ask", name: "Ask", description: undefined },
          { value: "code", name: "Code", description: "Edits" },
        ],
      },
    ]);
  });
  test("an explicit mode option wins over the legacy block", () => {
    const explicit = {
      id: "mode",
      name: "Mode",
      category: "mode",
      type: "select" as const,
      currentValue: "x",
      options: [{ value: "x", name: "X" }],
    };
    const built = buildConfigOptions({ sessionId: "s", configOptions: [explicit], modes });
    expect(built.filter((option) => option.category === "mode")).toHaveLength(1);
    expect(built[0]?.id).toBe("mode");
  });
  test("nothing advertised, nothing built", () => {
    expect(buildConfigOptions({ sessionId: "s" })).toEqual([]);
  });
});

describe("pickableSessions", () => {
  test("keeps rows with a string id, and cwd only when it is a string", () => {
    expect(
      pickableSessions({
        sessions: [{ sessionId: "a", cwd: "/w" }, { sessionId: "b", cwd: 4 }, { cwd: "/x" }, null],
      }),
    ).toEqual([{ sessionId: "a", cwd: "/w" }, { sessionId: "b" }]);
    expect(pickableSessions({ sessions: "nope" })).toEqual([]);
    expect(pickableSessions(undefined)).toEqual([]);
  });
});

describe("readSessionList", () => {
  test("promotes a valid message count and sorts newest first", () => {
    const list = readSessionList({
      sessions: [
        { sessionId: "old", cwd: "/w", updatedAt: "2026-01-01", _meta: { messageCount: 4 } },
        { sessionId: "new", cwd: "/w", updatedAt: "2026-02-01", _meta: { messageCount: 2.5 } },
        { sessionId: "none", cwd: "/w" },
      ],
    });
    expect(list.map((s) => s.sessionId)).toEqual(["new", "old", "none"]);
    expect(list.find((s) => s.sessionId === "old")).toEqual({
      sessionId: "old",
      cwd: "/w",
      updatedAt: "2026-01-01",
      messageCount: 4,
    });
    expect("messageCount" in list[0]!).toBe(false);
  });
  test("a missing list is empty", () => {
    expect(readSessionList(undefined)).toEqual([]);
    expect(readSessionList({ sessions: {} })).toEqual([]);
  });
});

describe("syntheticConfigMethod", () => {
  test("model and mode route to their own methods; others use set_config_option", () => {
    expect(syntheticConfigMethod(MODEL_CONFIG_ID)).toEqual({
      method: "session/set_model",
      key: "modelId",
    });
    expect(syntheticConfigMethod(MODE_CONFIG_ID)).toEqual({
      method: "session/set_mode",
      key: "modeId",
    });
    expect(syntheticConfigMethod("thinking")).toBeUndefined();
  });
});
