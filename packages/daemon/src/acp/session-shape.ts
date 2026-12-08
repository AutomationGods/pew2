/**
 * Pure readers for what an agent answers `connectProvider` with: its handshake
 * capabilities, a new or restored session, and its session list.
 */
import type { PromptCapabilities } from "./promptBlocks.js";
import {
  MODE_CONFIG_ID,
  MODEL_CONFIG_ID,
  modelsAsConfigOption,
  normaliseConfigOptions,
  type AgentSession,
  type ConfigOption,
  type GgCapabilities,
  type GgGoalMeta,
  type SessionModelState,
} from "./connect-types.js";

export interface InitializeResult {
  agentCapabilities?: {
    loadSession?: boolean;
    promptCapabilities?: PromptCapabilities;
    sessionCapabilities?: { list?: unknown; resume?: unknown };
    _meta?: { gg?: GgCapabilities };
  };
}

export interface AgentCapabilities {
  canLoadSession: boolean;
  canResumeSession: boolean;
  promptCapabilities: PromptCapabilities | undefined;
  canListSessions: boolean;
  ggCapabilities: GgCapabilities | undefined;
}

export function readCapabilities(initialized: InitializeResult): AgentCapabilities {
  const caps = initialized.agentCapabilities;
  const rawGg = caps?._meta?.gg;
  return {
    canLoadSession: caps?.loadSession === true,
    // `session/resume` reconnects to a stored conversation *without* replaying it.
    //
    // Worth a separate capability check because it is the difference between
    // reopening a conversation in 150ms and in 1.2s: measured against GG Coder, a
    // `session/load` of one long conversation pushed 8,354 update notifications
    // and blocked for 938ms — all of which the daemon then discarded, because it
    // had already painted the same history from its own cache.
    //
    // `{}` is how ACP says "supported" for a capability with no options of its
    // own, so presence is the test, not truthiness.
    canResumeSession: caps?.sessionCapabilities?.resume !== undefined,
    // How an attachment may be sent to this agent: pixels inline, file text
    // inline, or a path it can open for itself.
    promptCapabilities: caps?.promptCapabilities,
    // Asking an agent that never advertised `session/list` is a protocol error,
    // not an empty list, so the capability is checked rather than the call tried.
    canListSessions: caps?.sessionCapabilities?.list !== undefined,
    ggCapabilities: rawGg && typeof rawGg === "object" ? rawGg : undefined,
  };
}

export type NewSessionResult = {
  sessionId: string;
  configOptions?: ConfigOption[];
  models?: SessionModelState;
  modes?: {
    currentModeId: string;
    availableModes: { id: string; name: string; description?: string }[];
  };
  _meta?: { gg?: { goal?: unknown } };
};

export function readGoalMeta(created: NewSessionResult): GgGoalMeta | undefined {
  const goal = created._meta?.gg?.goal as Partial<GgGoalMeta> | undefined;
  if (!goal || typeof goal.id !== "string") return undefined;
  return {
    id: goal.id,
    ...(typeof goal.phase === "string" ? { phase: goal.phase } : {}),
    ...(typeof goal.paused === "boolean" ? { paused: goal.paused } : {}),
    needsKickoff: goal.needsKickoff === true,
  };
}

// Three shapes, all live in the wild, and an agent may send more than one.
// Claude Code returns `models` + `modes` and no `configOptions` at all, so
// reading only the last of these silently dropped its entire model list.
export function buildConfigOptions(created: NewSessionResult): ConfigOption[] {
  const advertised = normaliseConfigOptions(created.configOptions);
  const modes: ConfigOption[] = created.modes
    ? [
        {
          id: MODE_CONFIG_ID,
          name: "Mode",
          category: "mode",
          type: "select",
          currentValue: created.modes.currentModeId,
          options: created.modes.availableModes.map((mode) => ({
            value: mode.id,
            name: mode.name,
            description: mode.description,
          })),
        },
      ]
    : [];

  // An explicit `configOptions` entry always wins: it is the current
  // protocol, so it must not be shadowed by the legacy block describing the
  // same thing.
  const has = (category: string) => advertised.some((option) => option.category === category);
  return [
    ...advertised,
    ...(has("model") ? [] : modelsAsConfigOption(created.models)),
    ...(has("mode") ? [] : modes),
  ];
}

/** The `session/list` rows `pickSession` chooses from: those with a string id. */
export function pickableSessions(
  listed: { sessions?: unknown } | undefined,
): { sessionId: string; cwd?: string }[] {
  return (Array.isArray(listed?.sessions) ? listed.sessions : []).flatMap((row: unknown) => {
    const r = row as { sessionId?: unknown; cwd?: unknown } | null;
    return typeof r?.sessionId === "string"
      ? [{ sessionId: r.sessionId, ...(typeof r.cwd === "string" ? { cwd: r.cwd } : {}) }]
      : [];
  });
}

/**
 * The agent's sessions, newest first. ACP keeps agent-specific list data in
 * `_meta`; the one field the drawer understands is promoted so it survives the
 * typed daemon/app wire boundary.
 */
export function readSessionList(result: { sessions?: unknown } | undefined): AgentSession[] {
  const listed = (Array.isArray(result?.sessions) ? result.sessions : []) as (AgentSession & {
    _meta?: { messageCount?: unknown };
  })[];
  return (
    listed
      .map(({ _meta, ...session }) => {
        const messageCount = _meta?.messageCount;
        return {
          ...session,
          ...(typeof messageCount === "number" &&
          Number.isInteger(messageCount) &&
          messageCount >= 0
            ? { messageCount }
            : {}),
        };
      })
      // Newest first, so both the project fold and the history cap see the
      // list in the order the drawer renders it.
      .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
  );
}

/**
 * The selectors synthesised from `models` and `modes` have no config id the
 * agent knows, so each routes to its own dedicated method instead.
 */
export function syntheticConfigMethod(
  configId: string,
): { method: string; key: string } | undefined {
  if (configId === MODEL_CONFIG_ID) return { method: "session/set_model", key: "modelId" };
  if (configId === MODE_CONFIG_ID) return { method: "session/set_mode", key: "modeId" };
  return undefined;
}
