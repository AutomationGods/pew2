/**
 * The client side of one agent connection: which session each update,
 * permission request and GG extension belongs to, the questions still waiting
 * for the phone, and the `client()` handlers that route them.
 */
import { client } from "@agentclientprotocol/sdk";
import { desktopAskId, readDesktopState } from "./sharedDesktop.js";
import { applyConfigUpdate } from "./connect-helpers.js";
import {
  readAvailableCommands,
  type AskAnswer,
  type AvailableCommand,
  type ConfigOption,
  type ConnectOptions,
  type DesktopAnswers,
  type GgCallbacks,
  type GgGoalMeta,
} from "./connect-types.js";

/** Where one session's traffic goes. */
export interface SessionRoute {
  onUpdate: (payload: unknown) => void;
  onPermissionRequest: ConnectOptions["onPermissionRequest"];
  onConfigOptions?: (options: ConfigOption[]) => void;
  gg?: GgCallbacks;
}

export interface CurrentSession {
  sessionId: string;
  configOptions: ConfigOption[];
  goal?: GgGoalMeta;
}

type PermissionAnswer = { optionId: string; answers?: DesktopAnswers } | null;

/** GG Coder's notifications, each forwarded as-is to its session's callback, in registration order. */
const GG_NOTIFICATIONS = [
  ["_gg/queue_update", "onQueueUpdate"],
  ["_gg/goal_state", "onGoalState"],
  ["_gg/plan_state", "onPlanState"],
  ["_gg/session_reset", "onSessionReset"],
  ["_gg/autopilot_state", "onAutopilotState"],
  ["_gg/autopilot_event", "onAutopilotEvent"],
  ["_gg/checklist_changed", "onChecklistChanged"],
] as const satisfies readonly (readonly [string, keyof GgCallbacks])[];

export function createSessionRouter({
  sharedDesktop,
  fallbackPermission,
}: {
  /** The GG Coder desktop, whose questions the desk can answer first. */
  sharedDesktop: boolean;
  fallbackPermission: ConnectOptions["onPermissionRequest"];
}) {
  // Open permission requests, keyed by the id the app answers with.
  //
  // `null` is settled-without-an-answer: closing the connection has to resolve
  // every entry it still holds, or the `session/request_permission` handler
  // awaits a promise nobody can ever fulfil — which retains the request, its
  // handler and the closure around this whole connection for the life of the
  // daemon process.
  const pending = new Map<string, (answer: PermissionAnswer) => void>();
  let permissionCounter = 0;
  // GG Coder desktop questions still open, so the desk answering one first
  // can settle the phone's copy instead of leaving a dead sheet behind.
  const desktopAsks = new Map<string, { askId: string; sessionId?: string }>();
  // Same rule for GG's `_gg/ask_user` questions: `null` answers as cancel.
  const asksPending = new Map<string, (result: AskAnswer | null) => void>();
  let askCounter = 0;

  // Updates and permission requests are routed per agent session: `adopt`
  // puts a second session on this connection, and the probe's throwaway must
  // never write into a live conversation. `pendingRoute` covers the window
  // inside `session/new`, whose id only exists once it resolves.
  const updateHandlers = new Map<string, (payload: unknown) => void>();
  const permissionHandlers = new Map<string, ConnectOptions["onPermissionRequest"]>();
  const ggHandlers = new Map<string, GgCallbacks>();
  const configHandlers = new Map<string, (options: ConfigOption[]) => void>();
  let pendingRoute: SessionRoute | undefined;
  const ggRoute = (params: unknown): GgCallbacks | undefined => {
    const sid = (params as { sessionId?: unknown } | null)?.sessionId;
    return (typeof sid === "string" ? ggHandlers.get(sid) : undefined) ?? pendingRoute?.gg;
  };

  const state: {
    /**
     * Commands arrive as a notification after `session/new` resolves, so they
     * cannot be part of its result. Captured here rather than only forwarded,
     * because the capability probe throws its updates away and still needs them:
     * the app offers commands in the empty state, before a session exists.
     */
    availableCommands: AvailableCommand[];
    /**
     * The session prompts target. Initialised rather than left unset:
     * `session/load` replays through the notification handler *before* the
     * first open assigns it, and the config branch there reads this.
     */
    current: CurrentSession;
  } = {
    availableCommands: [],
    current: { sessionId: "", configOptions: [] },
  };

  /** The desk closed questions the phone still shows: settle the phone's copies. */
  function settleDesktopAsks(sid: string | undefined, closedAsks: readonly string[]) {
    for (const [requestId, ask] of desktopAsks) {
      if (ask.sessionId === sid && closedAsks.includes(ask.askId)) {
        pending.get(requestId)?.(null);
        pending.delete(requestId);
        desktopAsks.delete(requestId);
      }
    }
  }

  let app = client({ name: "pew2-daemon" })
    .onNotification("session/update", async (ctx: { params: unknown }) => {
      const params = ctx.params as {
        sessionId?: string;
        update?: {
          sessionUpdate?: string;
          availableCommands?: unknown;
          configOptions?: unknown;
          currentModeId?: unknown;
        };
      };
      if (params?.update?.sessionUpdate === "available_commands_update") {
        state.availableCommands = readAvailableCommands(params.update.availableCommands);
      }
      // The agent changing the session's selectors on its own. Scoped to the
      // session prompts actually target: one connection carries several — the
      // capability probe's throwaway, and whatever `adopt` opened before this —
      // and letting any of them write here would hand a live conversation the
      // wrong agent's model list.
      if (params?.sessionId && params.sessionId === state.current.sessionId) {
        const changed = applyConfigUpdate(state.current.configOptions, params.update);
        if (changed) {
          state.current = { ...state.current, configOptions: changed };
          configHandlers.get(params.sessionId)?.(changed);
        }
      }
      const sid = params?.sessionId;
      const desktopState = sharedDesktop ? readDesktopState(ctx.params) : undefined;
      if (desktopState) settleDesktopAsks(sid, desktopState.closedAsks);
      const handler = (sid ? updateHandlers.get(sid) : undefined) ?? pendingRoute?.onUpdate;
      handler?.(ctx.params);
    })
    .onRequest("session/request_permission", async (ctx: { params: unknown }) => {
      const requestId = `perm_${++permissionCounter}`;
      // Register the resolver *before* notifying, otherwise a caller that answers
      // synchronously finds no pending entry and the agent waits forever.
      const answered = new Promise<PermissionAnswer>((resolve) => {
        pending.set(requestId, resolve);
      });
      const sid = (ctx.params as { sessionId?: string })?.sessionId;
      const askId = sharedDesktop ? desktopAskId(ctx.params) : undefined;
      if (askId) desktopAsks.set(requestId, { askId, sessionId: sid });
      const handler =
        (sid ? permissionHandlers.get(sid) : undefined) ??
        pendingRoute?.onPermissionRequest ??
        fallbackPermission;
      handler({ requestId, params: ctx.params });
      const answer = await answered;
      desktopAsks.delete(requestId);
      // Null means the connection went away with the question unanswered. ACP
      // has a word for that, and saying it lets the agent unwind instead of
      // sitting on a request whose client no longer exists.
      if (answer === null) return { outcome: { outcome: "cancelled" } };
      // A question card's answers ride in _meta, and only to the GG Coder
      // desktop, which is the one agent that asked for them.
      return {
        outcome: { outcome: "selected", optionId: answer.optionId },
        ...(askId && answer.answers ? { _meta: { ggDesktopAnswers: answer.answers } } : {}),
      };
    })
    // GG Coder's ask_user. Exactly the permission rule: the resolver is
    // registered before anyone is told, and a connection that closes with the
    // question open answers it as cancelled rather than leaving it hanging.
    .onRequest(
      "_gg/ask_user",
      (params: unknown) => params,
      async (ctx: { params: unknown; signal?: AbortSignal }) => {
        const requestId = `ask_${++askCounter}`;
        const answered = new Promise<AskAnswer | null>((resolve) => {
          asksPending.set(requestId, resolve);
        });
        const handler = ggRoute(ctx.params)?.onAskUser;
        if (!handler) {
          asksPending.delete(requestId);
          return { action: "cancel" };
        }
        const route = ggRoute(ctx.params);
        // Never timed out here: an ask stays open past its turn by design.
        // Only the agent withdrawing it (or close) ends it unanswered.
        ctx.signal?.addEventListener(
          "abort",
          () => {
            const resolve = asksPending.get(requestId);
            if (!resolve) return;
            asksPending.delete(requestId);
            route?.onAskClosed?.(requestId);
            resolve(null);
          },
          { once: true },
        );
        handler({ requestId, params: ctx.params });
        return (await answered) ?? { action: "cancel" };
      },
    );
  for (const [method, callback] of GG_NOTIFICATIONS) {
    app = app.onNotification(
      method,
      (params: unknown) => params,
      async (ctx: { params: unknown }) => {
        ggRoute(ctx.params)?.[callback]?.(ctx.params);
      },
    );
  }

  return {
    app,
    state,
    /** Sends a session's traffic to `route` from now on. */
    setRoute(sessionId: string, route: SessionRoute) {
      updateHandlers.set(sessionId, route.onUpdate);
      permissionHandlers.set(sessionId, route.onPermissionRequest);
      if (route.gg) ggHandlers.set(sessionId, route.gg);
      if (route.onConfigOptions) configHandlers.set(sessionId, route.onConfigOptions);
    },
    /** Covers a session being opened, whose id is not known until it resolves. */
    setPendingRoute(route: SessionRoute | undefined) {
      pendingRoute = route;
    },
    answerPermission: (requestId: string, optionId: string, answers?: DesktopAnswers): boolean => {
      const resolve = pending.get(requestId);
      if (!resolve) return false;
      pending.delete(requestId);
      resolve({ optionId, ...(answers ? { answers } : {}) });
      return true;
    },
    answerAsk: (requestId: string, result: AskAnswer): boolean => {
      const resolve = asksPending.get(requestId);
      if (!resolve) return false;
      asksPending.delete(requestId);
      resolve(result);
      return true;
    },
    /**
     * Settles every open question as unanswered. An unresolved promise here is
     * a request the agent is still blocked on, and its resolver keeps this
     * connection's entire closure reachable.
     */
    settleAll() {
      for (const resolve of pending.values()) resolve(null);
      pending.clear();
      desktopAsks.clear();
      for (const resolve of asksPending.values()) resolve(null);
      asksPending.clear();
    },
  };
}
