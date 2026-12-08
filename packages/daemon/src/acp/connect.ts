/**
 * Spawns a provider process and speaks ACP to it over stdio.
 *
 * Everything the agent emits is funnelled into a single ordered callback so the
 * session log stays the one source of truth. Permission requests are surfaced
 * the same way, and resolved later by id when the phone answers.
 */
import { ndJsonStream } from "@agentclientprotocol/sdk";
import { humanError } from "../errors.js";
import type { StoredAttachment } from "../attachments.js";
import { promptBlocks } from "./promptBlocks.js";
import { SESSION_HISTORY_LIMIT } from "../session-history.js";
import { hydrateMessageCounts } from "./messageCounts.js";
import { foldProjects } from "../projects.js";
import { SHARED_DESKTOP_PROVIDER } from "./sharedDesktop.js";
import { spawnAgent } from "./spawn-agent.js";
import { createSessionRouter, type CurrentSession, type SessionRoute } from "./session-router.js";
import {
  buildConfigOptions,
  pickableSessions,
  readCapabilities,
  readGoalMeta,
  readSessionList,
  syntheticConfigMethod,
  type InitializeResult,
  type NewSessionResult,
} from "./session-shape.js";

import {
  normaliseConfigOptions,
  type AcpSessionHandle,
  type AdoptOptions,
  type AgentSessionList,
  type ConnectOptions,
} from "./connect-types.js";

export {
  MODE_CONFIG_ID,
  MODEL_CONFIG_ID,
  type AcpSessionHandle,
  type AdoptOptions,
  type AgentSession,
  type AgentSessionList,
  type AskAnswer,
  type AvailableCommand,
  type ConfigOption,
  type ConnectOptions,
  type DesktopAnswers,
  type GgCallbacks,
  type GgCapabilities,
  type GgGoalMeta,
  type PromptOptions,
} from "./connect-types.js";

import {
  HANDSHAKE_TIMEOUT_MARKER,
  HANDSHAKE_TIMEOUT_MS,
  restoreMethodFor,
  toWebStreams,
  withTimeout,
} from "./connect-helpers.js";

export { HANDSHAKE_TIMEOUT_MARKER, restoreMethodFor, withTimeout } from "./connect-helpers.js";
export { launchSpec } from "./launch.js";

export async function connectProvider(options: ConnectOptions): Promise<AcpSessionHandle> {
  const { provider, cwd } = options;
  const { child, stop, setExitHandler, failureContext } = await spawnAgent(provider, cwd, options);

  const router = createSessionRouter({
    sharedDesktop: options.provider.manifest.id === SHARED_DESKTOP_PROVIDER,
    fallbackPermission: options.onPermissionRequest,
  });
  const { state } = router;

  const { input, output } = toWebStreams(child);
  const stream = ndJsonStream(output, input);
  const connection = router.app.connect(stream);

  // Bounded, because this await is the one that used to hang forever. Nothing
  // downstream — the capability probe, the app's session list — has a timeout of
  // its own, so an agent that never answers left the phone on a loading skeleton
  // with no error, no log line and no way back except restarting the daemon.
  const handshake = withTimeout(
    connection.agent.request("initialize", {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
        // Opt in to boolean selectors; agents must not send them otherwise.
        session: { configOptions: { boolean: {} } },
        // GG Coder registers its ask_user tool only for clients that can answer
        // it. Inert for every other agent: `_meta` is ACP's extension slot.
        _meta: { gg: { askUser: true, planReview: true } },
      },
      clientInfo: { name: "pew2", title: "pew2", version: "0.1.0" },
    }),
    options.handshakeTimeoutMs ?? HANDSHAKE_TIMEOUT_MS,
    () => {
      // The process is wedged, not merely slow: leaving it running would leak a
      // child per attempt for as long as the user keeps tapping. No grace, since
      // it has already failed to answer for the whole handshake window — but by
      // group, or a wrapped agent survives the launcher it was started behind.
      stop(0);
      return new Error(
        `'${provider.manifest.name}' ${HANDSHAKE_TIMEOUT_MARKER}. ${failureContext()}`,
      );
    },
  );

  // An agent that dies immediately — bad arguments, missing config — already
  // rejects here promptly, but as a bare "ACP connection closed" that names
  // neither the agent nor the reason it printed on the way out.
  const initialized = (await handshake.catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes(HANDSHAKE_TIMEOUT_MARKER)) throw error;
    throw new Error(`'${provider.manifest.name}' failed to start: ${message}. ${failureContext()}`);
  })) as InitializeResult;

  const { canLoadSession, canResumeSession, promptCapabilities, canListSessions, ggCapabilities } =
    readCapabilities(initialized);

  // Resuming replays the agent's own history through the update handler before
  // it resolves, so the route must exist before the request is made.
  async function openSession(
    loadSessionId: string | undefined,
    /**
     * Where this session runs. Defaults to the directory the process was
     * spawned in, which is right for the first session on a cold connection
     * and wrong for every adopted one.
     */
    sessionCwd: string,
    route: SessionRoute,
    /** The caller already has the transcript; see {@link ConnectOptions.haveHistory}. */
    haveHistory = false,
  ): Promise<CurrentSession> {
    if (loadSessionId) router.setRoute(loadSessionId, route);
    // Belongs to the session being replaced, and the next one may be a
    // different project entirely.
    state.availableCommands = [];
    router.setPendingRoute(route);
    try {
      const restoreMethod = restoreMethodFor(haveHistory, canResumeSession);
      const created: NewSessionResult = loadSessionId
        ? {
            ...((await connection.agent.request(restoreMethod, {
              sessionId: loadSessionId,
              cwd: sessionCwd,
              mcpServers: [],
            })) as Omit<NewSessionResult, "sessionId">),
            sessionId: loadSessionId,
          }
        : ((await connection.agent.request("session/new", {
            cwd: sessionCwd,
            mcpServers: [],
          })) as NewSessionResult);
      router.setRoute(created.sessionId, route);
      const goal = readGoalMeta(created);
      return {
        sessionId: created.sessionId,
        configOptions: buildConfigOptions(created),
        ...(goal ? { goal } : {}),
      };
    } finally {
      router.setPendingRoute(undefined);
    }
  }

  // Opening the first session is the last thing that can fail before the caller
  // gets a handle — and until it does, nothing else has a reference to this
  // process. So a failure here has to kill it: there is no `close()` to call
  // when the call you would have got it from is the one that threw.
  //
  // `pew2 setup` proved the cost. Every agent that answered the handshake and
  // then failed to open a session — the ordinary not-signed-in case — left a
  // live process behind, one per agent per run, until the machine was rebooted.
  //
  // Bounded for the same reason the handshake is: an agent that accepts
  // `session/new` and never answers used to hang this await for ever, with the
  // child parked on it.
  try {
    let loadSessionId = options.loadSessionId;
    if (options.pickSession) {
      if (!canListSessions) throw new Error(`'${provider.manifest.name}' cannot list its conversations.`);
      const listed = (await withTimeout(
        connection.agent.request("session/list", {}),
        options.handshakeTimeoutMs ?? HANDSHAKE_TIMEOUT_MS,
        () => new Error(`'${provider.manifest.name}' never listed its conversations.`),
      )) as { sessions?: unknown };
      loadSessionId = options.pickSession(pickableSessions(listed));
      if (!loadSessionId) throw new Error(`'${provider.manifest.name}' has no matching conversation.`);
    }
    state.current = await withTimeout(
      openSession(
        loadSessionId,
        cwd,
        {
          onUpdate: options.onUpdate,
          onPermissionRequest: options.onPermissionRequest,
          onConfigOptions: options.onConfigOptions,
          gg: options.gg,
        },
        options.haveHistory,
      ),
      options.handshakeTimeoutMs ?? HANDSHAKE_TIMEOUT_MS,
      () =>
        new Error(
          `'${provider.manifest.name}' answered the handshake but never opened a session. ${failureContext()}`,
        ),
    );
  } catch (error) {
    // No grace period: it either never answered, or answered with a refusal it
    // has already finished sending.
    stop(0);
    throw error;
  }

  /** Reflects a selector change locally, for replies that do not restate the list. */
  const withValue = (configId: string, value: string | boolean) =>
    state.current.configOptions.map((option) =>
      option.id === configId ? { ...option, currentValue: value } : option,
    );

  return {
    connection,
    child,
    get sessionId() {
      return state.current.sessionId;
    },
    get configOptions() {
      return state.current.configOptions;
    },
    get availableCommands() {
      return state.availableCommands;
    },
    get goal() {
      return state.current.goal;
    },
    ggCapabilities,
    canLoadSession,

    async adopt(adoptOptions: AdoptOptions) {
      state.current = await openSession(
        adoptOptions.loadSessionId,
        adoptOptions.cwd,
        {
          onUpdate: adoptOptions.onUpdate,
          onPermissionRequest: adoptOptions.onPermissionRequest,
          onConfigOptions: adoptOptions.onConfigOptions,
          gg: adoptOptions.gg,
        },
        adoptOptions.haveHistory,
      );
      setExitHandler(adoptOptions.onExit);
    },

    async listSessions(): Promise<AgentSessionList> {
      if (!canListSessions) return { sessions: [], projects: [], all: [] };
      const all = readSessionList(
        (await connection.agent.request("session/list", {})) as { sessions?: unknown },
      );

      // Folded from the uncapped list deliberately: the cap below is a
      // recent-work window, and grouping *that* would offer only the projects
      // the user has touched this week as if they were all that existed.
      const projects = foldProjects(all);
      // Capped before counts are hydrated. This turns a provider with 600
      // archived chats into 30 small local reads instead of 600. The rows are
      // shared with `all`, so the newest ones carry their counts either way.
      const sessions = all.slice(0, SESSION_HISTORY_LIMIT);

      // Both agents have local indexes that are dramatically faster than
      // loading 30 transcripts one-by-one over ACP just to count visible rows.
      await hydrateMessageCounts(provider.manifest.id, sessions);

      // No per-session counting pass beyond that.
      //
      // There used to be one: for agents without a local index, every session
      // was opened with `session/load` purely to count the messages that came
      // back. Each load is a full transcript over a pipe — about 1.7s on GitHub
      // Copilot — so sixteen conversations took 28 seconds, and the drawer had
      // nothing to show for the whole time. What it bought was a subtitle.
      //
      // No ACP client does this. Zed, PostHog's desktop agent, qwen-code and
      // vscode-acp all return `session/list` as the agent gives it and page
      // with a cursor; the count is simply absent when the agent does not
      // supply one, which the app already renders as a plain title.

      return { sessions, projects, all };
    },
    async setConfigOption(configId: string, value: string | boolean) {
      try {
        const synthetic = syntheticConfigMethod(configId);

        if (synthetic) {
          await connection.agent.request(synthetic.method, {
            sessionId: state.current.sessionId,
            [synthetic.key]: String(value),
          });
          // Neither method returns anything useful, so reflect it locally.
          const updated = withValue(configId, value);
          state.current = { ...state.current, configOptions: updated };
          return updated;
        }

        const result = (await connection.agent.request("session/set_config_option", {
          sessionId: state.current.sessionId,
          configId,
          ...(typeof value === "boolean" ? { type: "boolean" } : {}),
          value,
        })) as { configOptions?: unknown };
        // The agent replies with the complete list, so trust it over local
        // state — but only when it actually sent one. Not every agent echoes the
        // list back, and treating a silent reply as "no options" wiped every
        // selector the session had: pick a model, lose the thinking level and
        // the mode with it.
        const echoed = normaliseConfigOptions(result?.configOptions);
        const updated = echoed.length > 0 ? echoed : withValue(configId, value);
        state.current = { ...state.current, configOptions: updated };
        return updated;
      } catch (error) {
        // The agent's real reason travels in the JSON-RPC `data`, so reading
        // `.message` here would substitute a bare "Internal error" and throw
        // the explanation away before anyone could see it.
        const detail = humanError(error);
        // Name the option only when the agent's own wording does not, so the
        // message stays one short sentence instead of saying it twice.
        // `cause` keeps the agent's original error for anyone reading a stack
        // trace, while the message stays the short readable one.
        throw new Error(
          detail.includes(configId) ? detail : `Could not set '${configId}': ${detail}`,
          { cause: error },
        );
      }
    },
    promptCapabilities,
    prompt: (text: string, attachments: readonly StoredAttachment[] = [], promptOptions = {}) =>
      promptOptions.goalTurn || promptOptions.planDecision
        ? // A GG Goals turn or a plan decision: empty prompt, the turn kind rides in `_meta`.
          connection.agent.request<unknown>("session/prompt", {
            sessionId: state.current.sessionId,
            prompt: [],
            _meta: {
              gg: promptOptions.goalTurn
                ? { goalTurn: promptOptions.goalTurn }
                : { planDecision: promptOptions.planDecision },
            },
          })
        : connection.agent.request("session/prompt", {
            sessionId: state.current.sessionId,
            prompt: promptBlocks(text, attachments, promptCapabilities),
          }),
    extRequest: <T,>(method: string, params: Record<string, unknown>) =>
      connection.agent.request<T>(method, params),
    answerAsk: router.answerAsk,
    cancel: () =>
      connection.agent.notify("session/cancel", { sessionId: state.current.sessionId }),
    answerPermission: router.answerPermission,
    close() {
      // Settle before tearing the transport down: an unresolved promise here is
      // a permission request the agent is still blocked on, and its resolver
      // keeps this connection's entire closure reachable.
      router.settleAll();
      connection.close();
      stop();
    },
  };
}
