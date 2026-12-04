/**
 * The state transition for one decrypted daemon frame, once the socket handler
 * (`daemonFrame.ts`) has done everything that must happen outside an updater.
 * Runs inside `setState`, so it stays pure: React may invoke it twice.
 */
import type { RefObject } from "react";
import { mergeAgentSessions, replaceAgentSessionStub } from "./agentHistory";
import { recordReceipt } from "./turnReceipts";
import { adoptPendingSession, pendingSessionKey } from "./pendingSession";
import { foldActivity, summariseActivity, IDLE_ACTIVITY } from "./activity";
import { findDuplicateError } from "./errorDedup";
import { isEmptyChunk, readChunk, type Chunk } from "./chunks";
import { readAvailableCommands } from "./slashCommands";
import { readUsage } from "./contextUsage";
import { applyChunk, capTurns, isOptimistic, titledBy } from "./replayFold";
import { readPermissionRequest } from "./permissions";
import type { Session } from "./daemonTypes";
import { firstUserText, type State, type TurnFinished } from "./daemonState";
import { revertConfigChoice, settleConfigChoice } from "./configTruth";
import { keepKnownProjects } from "./lastKnown";

/** What the handler worked out before the update, read by the transition. */
export interface MessageScope {
  sessionRef: RefObject<string | undefined>;
  pendingCapabilities: RefObject<Set<string>>;
  claimsScreen: boolean;
  adoptedRequestId: string | undefined;
  completedTurn: TurnFinished | undefined;
  now: number;
}

// `message` is `any` exactly as it was in useDaemon.ts: a decrypted frame.
type Frame = any;
type Handler = (prev: State, message: Frame, scope: MessageScope) => State;

const HANDLERS = new Map<unknown, Handler>(
  Object.entries({
    providers: reduceProviders,
    "provider.capabilities": reduceCapabilities,
    "provider.sessions": reduceProviderSessions,
    "session.started": reduceSessionStarted,
    "session.idle": reduceSessionIdle,
    "session.config": reduceSessionConfig,
    "session.event": reduceSessionEvent,
    error: reduceError,
  }),
);

export function reduceMessage(prev: State, message: Frame, scope: MessageScope): State {
  const handler = HANDLERS.get(message.t);
  return handler ? handler(prev, message, scope) : prev;
}

/** Applies `patch` to the session with `id`, leaving every other row as it was. */
function patchSession(
  sessions: Session[],
  id: unknown,
  patch: (session: Session) => Session,
): Session[] {
  return sessions.map((session) => (session.id === id ? patch(session) : session));
}

function reduceProviders(prev: State, message: Frame, scope: MessageScope): State {
  return {
    ...prev,
    machineName: message.machine?.name || prev.machineName,
    providers: message.providers ?? [],
    // Absent means "nothing to report" *or* "a daemon too old to
    // have the field", and both have to clear the notice — a
    // banner the daemon can no longer take back would outlive the
    // update it describes.
    update: message.update,
    canCreateWorkspace: message.canCreateWorkspace === true,
    loadingSessions: scope.pendingCapabilities.current.size > 0,
  };
}

function mergeFrameSessions(prev: State, message: Frame): Session[] {
  return mergeAgentSessions(
    prev.sessions,
    message.providerId,
    message.sessions,
    message.canResume === true,
  );
}

function reduceCapabilities(prev: State, message: Frame, scope: MessageScope): State {
  // Fold in the conversations the agent already holds on disk, so
  // the drawer shows work started at the desk too.
  const sessions = mergeFrameSessions(prev, message);
  // Always publish the provider's completion. Even an empty response
  // must clear its own skeleton while unrelated probes continue.
  return {
    ...prev,
    sessions,
    // An empty list from a daemon still probing must not blank a list
    // already shown (remembered from a previous launch, or a fuller
    // answer); absent is "said nothing".
    projects: message.providerId
      ? keepKnownProjects(prev.projects, message.providerId, message.projects)
      : prev.projects,
    loadingSessions: scope.pendingCapabilities.current.size > 0,
  };
}

function reduceProviderSessions(prev: State, message: Frame): State {
  // One project's conversations, asked for when it was chosen. The
  // capped history in `provider.capabilities` is the newest work
  // across every project, so a project touched before that window
  // has nothing in the list until this lands.
  const answered = prev.loadingProject === `${message.providerId}:${message.cwd}`;
  return {
    ...prev,
    sessions: mergeFrameSessions(prev, message),
    // Cleared only by the answer it was set for: a reply for a
    // project the user has already moved on from must not end the
    // skeleton over the one they are waiting on.
    loadingProject: answered ? undefined : prev.loadingProject,
  };
}

/**
 * The optimistic turns a newly started session takes over.
 *
 * Same array when nothing is dropped, which is the common case: a
 * fresh identity re-renders the whole transcript for no change,
 * seen as the first prompt flickering the instant the session
 * opens — right after it was sent.
 *
 * Only the transcript on screen is a candidate: a conversation
 * announced while the user is reading a different one has no
 * optimistic turns of its own, and taking them from the visible
 * thread would move that thread's unsent prompt into it.
 */
function inheritedTurns(prev: State, claimsScreen: boolean): State["turns"] {
  const visibleTurns = claimsScreen ? prev.turns : [];
  const local = visibleTurns.filter(isOptimistic);
  return local.length === visibleTurns.length ? visibleTurns : local;
}

function liveSession(
  prev: State,
  message: Frame,
  turns: State["turns"],
  claimsScreen: boolean,
): Session {
  // A resumed conversation arrives with the agent's id for it. Its
  // drawer entry is a stub whose turns live on the agent's disk, so
  // this live session *replaces* it — prepending both would list
  // the same conversation twice.
  const agentSessionId = message.agentSessionId as string | undefined;
  const resumedFrom = agentSessionId
    ? prev.sessions.find((s) => s.agentSessionId === agentSessionId)
    : undefined;
  return {
    id: message.sessionId,
    providerId: message.providerId ?? prev.activeProviderId ?? "",
    title: firstUserText(turns) ?? resumedFrom?.title ?? "New conversation",
    startedAt: Date.now(),
    turns,
    configOptions: message.configOptions ?? [],
    agentSessionId,
    // The project this conversation belongs to, known now rather
    // than at the end of its first turn. The drawer filters by it,
    // so without it a new conversation was absent from the list
    // until it had finished replying.
    //
    // The daemon's answer only, never this phone's selected project
    // as a fallback: this frame is broadcast, and guessing would file
    // another device's work under whatever project this screen shows.
    // A session that arrives without one is left unplaced, and
    // `session.idle` still names it later.
    cwd: message.cwd ?? resumedFrom?.cwd,
    // A session started to deliver a first prompt is already
    // working; the drawer must say so from the moment it exists.
    // Only when this is that session: `prev.busy` describes the
    // conversation on screen, and copying it onto an unrelated one
    // is a row that pulses for work it is not doing.
    busy: claimsScreen ? prev.busy : undefined,
  };
}

function reduceSessionStarted(prev: State, message: Frame, scope: MessageScope): State {
  const { claimsScreen, adoptedRequestId } = scope;
  const turns = inheritedTurns(prev, claimsScreen);
  const live = liveSession(prev, message, turns, claimsScreen);
  // The row this client already added when it asked, if this is the
  // answer to that request. Adopting it in place keeps the
  // conversation where the user last saw it in the list instead of
  // removing a row and prepending a near-identical one.
  const sessions =
    adoptPendingSession(prev.sessions, adoptedRequestId, live) ??
    replaceAgentSessionStub(prev.sessions, live);
  // In the drawer either way — that is the whole point of this
  // frame — but the screen is only redirected when it was waiting
  // for this conversation. See `claimsScreen`.
  if (!claimsScreen) return { ...prev, sessions };

  // An empty conversation the user started stays on screen under
  // its real id now. See `startingSessionId`.
  const keepsStarting =
    adoptedRequestId && prev.startingSessionId === pendingSessionKey(adoptedRequestId);
  const resumed = message.resumed === true;
  return {
    ...prev,
    sessions,
    sessionId: message.sessionId,
    startingSessionId: keepsStarting ? message.sessionId : prev.startingSessionId,
    activeProviderId: message.providerId ?? prev.activeProviderId,
    configOptions: message.configOptions ?? [],
    // Keep any prompt already rendered optimistically: it belongs to
    // this session, which was started to deliver it.
    turns,
    // Keep the skeleton until the batched transcript follows this frame.
    loadingSession: resumed,
    // `prev.busy`, not `false`, for a session started to carry a
    // first prompt: `start` already marked it working and began the
    // clock. Overwriting that stopped the timer before the agent had
    // said anything, so the first turn of every conversation finished
    // without its "Answered in 4s".
    busy: resumed ? true : prev.busy,
  };
}

function reduceSessionIdle(prev: State, message: Frame, scope: MessageScope): State {
  // Arrives for every session, including ones this client is not
  // showing, so the flags are set per session and only the open
  // one touches the global spinner.
  const mine = message.sessionId === prev.sessionId;
  // What the turn did, summarised once. Only the visible session
  // has an `activity` to summarise — a background turn's tools were
  // never rendered — so this is undefined for the others, which is
  // also the honest answer: nothing was measured.
  const receipt = mine ? summariseActivity(prev.activity, scope.now) : undefined;
  // Stored on the conversation too, so reopening it shows the
  // same line rather than losing it to navigation.
  const sessions = patchSession(
    recordReceipt(prev.sessions, message.sessionId, receipt),
    message.sessionId,
    (session) => ({
      ...session,
      busy: false,
      permission: undefined,
      // Worth going back to until opened. Never for the conversation
      // on screen: its reply is already there to read.
      unread: !mine,
      folder: session.folder ?? message.folder,
    }),
  );
  const next = {
    ...prev,
    completedTurns: queueCompletedTurn(prev, scope.completedTurn),
    // Written even when unchanged: the key is always present afterwards.
    permission: prev.permission,
    receipt: prev.receipt,
    sessions,
  };
  if (!mine) return next;
  return {
    ...next,
    busy: false,
    // A turn cannot end while its agent is waiting to be let past a
    // tool, so an approval still standing here died with the turn.
    permission: undefined,
    // The live line exits here, and what it was doing becomes the receipt.
    activity: IDLE_ACTIVITY,
    receipt,
  };
}

/** A bounded transient notification queue, not transcript state. */
function queueCompletedTurn(prev: State, completedTurn: TurnFinished | undefined) {
  if (!completedTurn) return prev.completedTurns;
  return [...(prev.completedTurns ?? []), completedTurn].slice(-128);
}

function reduceSessionConfig(prev: State, message: Frame): State {
  const configOptions = message.configOptions ?? [];
  return {
    ...settleConfigChoice(prev, message.sessionId),
    configOptions,
    // Mirror into history so reopening restores the same selection.
    sessions: patchSession(prev.sessions, message.sessionId, (session) => ({
      ...session,
      configOptions,
    })),
  };
}

function reduceSessionEvent(prev: State, message: Frame, scope: MessageScope): State {
  const payload = message.payload;
  // Folded before anything else, and carried through every exit
  // below: a tool call is not a chunk, so most of this returns
  // early and would otherwise drop the very updates it is watching.
  const activity = foldActivity(prev.activity, payload, scope.now);
  // Same object when the event changed no tool, so a streamed word
  // of prose does not re-render the footer.
  const base = activity === prev.activity ? prev : { ...prev, activity };

  // Sent once per session rather than per turn, and specific to the
  // project the agent opened, so it is held until replaced.
  const commands = readAvailableCommands(payload);
  if (commands) return { ...base, commands };

  const usage = readUsage(payload);
  if (usage) return applyUsage(base, message, usage, scope);

  const permission = readPermissionRequest(payload);
  if (permission) return applyPermission(base, message, permission);

  const chunk = readChunk(payload);
  if (!chunk || isEmptyChunk(chunk)) return base;
  return applyLiveChunk(prev, base, message, chunk);
}

/**
 * How full the agent's context window is. Held like `commands` — it
 * describes the session, not this turn — and filtered to the session on
 * screen, since the daemon broadcasts every session's events.
 */
function applyUsage(
  base: State,
  message: Frame,
  usage: NonNullable<ReturnType<typeof readUsage>>,
  scope: MessageScope,
): State {
  // Kept on the conversation's row whether or not it's on screen,
  // so reopening it shows the reading straight away.
  const sessions = patchSession(base.sessions, message.sessionId, (row) => ({ ...row, usage }));
  if (message.sessionId !== scope.sessionRef.current) return { ...base, sessions };
  return { ...base, usage, sessions };
}

function applyPermission(
  base: State,
  message: Frame,
  permission: NonNullable<ReturnType<typeof readPermissionRequest>>,
): State {
  return {
    ...base,
    busy: false,
    permission,
    // Filed against the conversation as well as shown, so it is
    // still answerable after switching away — and so a reconnect,
    // which restates every open request, has something to
    // reconcile against.
    sessions: patchSession(base.sessions, message.sessionId, (session) => ({
      ...session,
      permission,
    })),
  };
}

/** Whether a chunk of this role means the agent is (still) working. */
function busyAfterChunk(role: Chunk["role"], current: boolean): boolean {
  if (role === "ken" || role === "note") return current;
  return role !== "system";
}

function applyLiveChunk(prev: State, base: State, message: Frame, chunk: Chunk): State {
  const turns = [...prev.turns];
  // Shared with the replay fold and with background sessions, so a
  // conversation reads the same whether it was watched live, caught
  // up after a drop, or written while the user was elsewhere.
  applyChunk(turns, `${message.sessionId}:${message.seq}`, chunk);
  // Bounded here rather than inside that helper: this is the one
  // place a turn is added to the visible transcript.
  const capped = capTurns(turns);
  // Mirror into history so the sidebar can reopen this later, and
  // title the session from its first user message.
  const sessions = patchSession(prev.sessions, message.sessionId, (session) => ({
    ...session,
    turns: capped,
    title: titledBy(session, chunk),
  }));
  return { ...base, turns: capped, sessions, busy: busyAfterChunk(chunk.role, base.busy) };
}

function reduceError(prev: State, message: Frame): State {
  // A desktop older than this app does not know an optional request.
  // That is not a failure of anything the user did, so nothing is
  // rendered — but a `provider.sessions` it cannot answer would leave
  // the drawer on its skeleton forever, so that one is undone.
  if (message.code === "unknown_message") {
    return prev.loadingProject === undefined ? prev : { ...prev, loadingProject: undefined };
  }
  // A pill tap the agent refused: the pill goes back, and the error
  // still reaches the transcript below like any other.
  const state =
    prev.pendingConfig && message.code === "command_failed" ? revertConfigChoice(prev) : prev;

  if (state.restoreTarget && (state.loadingSession || message.code === "resume_failed")) {
    return { ...state, busy: false, loadingSession: false, restoreError: message.message };
  }
  return {
    ...state,
    busy: false,
    loadingSession: false,
    turns: errorTurns(state.turns, message.message),
  };
}

function errorTurns(turns: State["turns"], text: string): State["turns"] {
  // Agents usually stream a failure as message text and then reject
  // the turn, so the same sentence arrives twice. Promote the copy
  // already on screen instead of appending a second one.
  const duplicate = findDuplicateError(turns, text);
  if (duplicate >= 0) {
    const next = [...turns];
    // Keep the agent's own wording; only its severity was wrong.
    next[duplicate] = { ...next[duplicate]!, role: "system" };
    return next;
  }
  return capTurns([
    ...turns,
    // Date.now() collides when two errors land in the same
    // millisecond; the length keeps it unique within the thread.
    { id: `err-${turns.length}-${Date.now()}`, role: "system", text },
  ]);
}
