import { describe, expect, test } from "bun:test";
import { reduceMessage, type MessageScope } from "./daemonReducer";
import { beginActivity, IDLE_ACTIVITY } from "./activity";
import type { State } from "./daemonState";

function state(extra: Partial<State> = {}): State {
  return {
    turns: [],
    providers: [],
    projects: [],
    sessions: [
      { id: "s1", providerId: "p", title: "One", startedAt: 1, turns: [], configOptions: [] },
      { id: "s2", providerId: "p", title: "Two", startedAt: 2, turns: [], configOptions: [] },
    ],
    configOptions: [],
    commands: [],
    busy: false,
    activity: IDLE_ACTIVITY,
    ...extra,
  } as unknown as State;
}

function scope(extra: Partial<MessageScope> = {}): MessageScope {
  return {
    sessionRef: { current: "s1" },
    pendingCapabilities: { current: new Set<string>() },
    claimsScreen: false,
    adoptedRequestId: undefined,
    completedTurn: undefined,
    now: 5000,
    ...extra,
  };
}

const event = (sessionId: string, payload: unknown, seq = 1) => ({
  t: "session.event",
  sessionId,
  seq,
  payload,
});
const text = (sessionUpdate: string, value: string) => ({
  update: { sessionUpdate, content: { type: "text", text: value } },
});

describe("reduceMessage dispatch", () => {
  test("an unknown or inherited frame type leaves state untouched", () => {
    const prev = state();
    expect(reduceMessage(prev, { t: "nope" }, scope())).toBe(prev);
    expect(reduceMessage(prev, { t: "toString" }, scope())).toBe(prev);
  });

  test("providers replaces the list and keeps the machine name when none is sent", () => {
    const prev = state({ machineName: "old" } as Partial<State>);
    const next = reduceMessage(prev, { t: "providers" }, scope());
    expect(next.machineName).toBe("old");
    expect(next.providers).toEqual([]);
    expect(next.canCreateWorkspace).toBe(false);
  });

  test("provider.sessions clears only the skeleton it answers", () => {
    const prev = state({ loadingProject: "p:/a" } as Partial<State>);
    const msg = { t: "provider.sessions", providerId: "p", cwd: "/a", sessions: [] };
    expect(reduceMessage(prev, msg, scope()).loadingProject).toBeUndefined();
    expect(reduceMessage(prev, { ...msg, cwd: "/b" }, scope()).loadingProject).toBe("p:/a");
  });
});

describe("session.started", () => {
  test("a background session joins the drawer without taking the screen", () => {
    const prev = state({ sessionId: "s1", busy: true } as Partial<State>);
    const next = reduceMessage(prev, { t: "session.started", sessionId: "n1" }, scope());
    expect(next.sessionId).toBe("s1");
    expect(next.sessions[0]).toMatchObject({
      id: "n1",
      title: "New conversation",
      busy: undefined,
    });
  });

  test("a resumed session on screen keeps the skeleton and marks busy", () => {
    const next = reduceMessage(
      state(),
      { t: "session.started", sessionId: "n1", providerId: "p", resumed: true },
      scope({ claimsScreen: true }),
    );
    expect(next).toMatchObject({
      sessionId: "n1",
      loadingSession: true,
      busy: true,
      activeProviderId: "p",
    });
  });
});

describe("session.idle", () => {
  test("the open session stops and gets a receipt; a background one is marked unread", () => {
    const prev = state({
      sessionId: "s1",
      busy: true,
      activity: beginActivity(1000),
    } as Partial<State>);
    const mine = reduceMessage(prev, { t: "session.idle", sessionId: "s1" }, scope());
    expect(mine).toMatchObject({ busy: false, activity: IDLE_ACTIVITY });
    expect(mine.receipt?.verb).toBe("Answered");
    expect(mine.sessions[0]!.unread).toBe(false);

    const other = reduceMessage(prev, { t: "session.idle", sessionId: "s2", folder: "f" }, scope());
    expect(other.busy).toBe(true);
    expect(other.sessions[1]).toMatchObject({ unread: true, folder: "f" });
  });

  test("completed turns are queued and capped", () => {
    const completedTurns = Array.from({ length: 128 }, (_, i) => ({ sessionId: `${i}` }));
    const next = reduceMessage(
      state({ completedTurns } as unknown as Partial<State>),
      { t: "session.idle", sessionId: "s2" },
      scope({ completedTurn: { sessionId: "new" } as never }),
    );
    expect(next.completedTurns).toHaveLength(128);
    expect(next.completedTurns!.at(-1)).toEqual({ sessionId: "new" } as never);
  });
});

describe("session.event", () => {
  test("usage is stored on the row, and shown only for the session on screen", () => {
    const usage = { update: { sessionUpdate: "usage_update", used: 5, size: 10 } };
    const here = reduceMessage(state(), event("s1", usage), scope());
    expect(here.usage).toEqual({ used: 5, size: 10 });
    const away = reduceMessage(state(), event("s2", usage), scope());
    expect(away.usage).toBeUndefined();
    expect(away.sessions[1]!.usage).toEqual({ used: 5, size: 10 });
  });

  test("a permission request stops busy and is filed on the conversation", () => {
    const next = reduceMessage(
      state({ busy: true }),
      event("s1", { kind: "permission_request", requestId: "r", params: {} }),
      scope(),
    );
    expect(next.busy).toBe(false);
    expect(next.permission?.requestId).toBe("r");
    expect(next.sessions[0]!.permission?.requestId).toBe("r");
  });

  test("an agent chunk is added and sets busy; an empty one changes nothing", () => {
    const prev = state();
    const next = reduceMessage(prev, event("s1", text("agent_message_chunk", "hi")), scope());
    expect(next.busy).toBe(true);
    expect(next.turns).toHaveLength(1);
    expect(next.sessions[0]!.turns).toBe(next.turns);
    expect(reduceMessage(prev, event("s1", text("agent_message_chunk", "")), scope())).toBe(prev);
  });

  test("commands are held from the event that sent them", () => {
    const next = reduceMessage(
      state(),
      event("s1", {
        update: {
          sessionUpdate: "available_commands_update",
          availableCommands: [{ name: "review", description: "d" }],
        },
      }),
      scope(),
    );
    expect(next.commands.map((c) => c.name)).toEqual(["review"]);
  });
});

describe("error", () => {
  test("an older daemon's unknown_message only ends a project skeleton", () => {
    const prev = state();
    expect(reduceMessage(prev, { t: "error", code: "unknown_message" }, scope())).toBe(prev);
    const loading = state({ loadingProject: "p:/a" } as Partial<State>);
    expect(
      reduceMessage(loading, { t: "error", code: "unknown_message" }, scope()).loadingProject,
    ).toBeUndefined();
  });

  test("a failed restore becomes a restore error, not a transcript turn", () => {
    const next = reduceMessage(
      state({ restoreTarget: "x", busy: true } as unknown as Partial<State>),
      { t: "error", code: "resume_failed", message: "gone" },
      scope(),
    );
    expect(next).toMatchObject({ busy: false, loadingSession: false, restoreError: "gone" });
    expect(next.turns).toEqual([]);
  });

  test("a repeated failure is promoted in place, a new one is appended", () => {
    const prev = state({
      turns: [{ id: "a", role: "agent", text: "Boom failed" }],
    } as Partial<State>);
    const dup = reduceMessage(prev, { t: "error", message: "Boom failed" }, scope());
    expect(dup.turns).toEqual([{ id: "a", role: "system", text: "Boom failed" }]);
    const fresh = reduceMessage(prev, { t: "error", message: "Other" }, scope());
    expect(fresh.turns).toHaveLength(2);
    expect(fresh.turns[1]).toMatchObject({ role: "system", text: "Other" });
  });
});
