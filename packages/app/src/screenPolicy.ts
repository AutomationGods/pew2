/**
 * Pure decisions behind the main screen (`Pew2Screen.tsx`), kept free of React
 * Native so `bun test` can load them.
 */
import type { ConfigOption, Provider, Session, Turn } from "./daemonTypes";
import { valueName } from "./ui/configSlots";
import type { ComposerAnchor, ComposerSelector } from "./ui/Composer";

/**
 * The agent on screen: the one the hook resolved (last used on this device),
 * or the first available one when that id no longer exists.
 */
export function pickActive(
  providers: Provider[],
  effectiveId: string | undefined,
): Provider | undefined {
  return providers.find((p) => p.id === effectiveId) ?? providers.find((p) => p.available);
}

export interface ConversationView {
  launchTitle: string | undefined;
  launching: boolean;
  inThread: boolean;
  sessionTitle: string;
}

/**
 * What the pane shows: a thread (live, launching or reopening) or home, and
 * the title over it. A just-launched goal or an empty new conversation opens
 * straight into its thread, "Starting" until the agent is up.
 */
export function conversationView(input: {
  launchingGoal: string | undefined;
  startingRow: Session | undefined;
  sessionId: string | undefined;
  turnCount: number;
  restoreTitle: string | undefined;
  restoring: boolean;
  sessions: readonly Session[];
  threadKey: string;
}): ConversationView {
  const { launchingGoal, startingRow, sessionId, turnCount } = input;
  const startingTitle = startingRow && !sessionId ? startingRow.title : undefined;
  const launchTitle = launchingGoal ?? startingTitle;
  const launching = launchTitle !== undefined && turnCount === 0 && !input.restoring;
  const inThread = turnCount > 0 || launching || startingRow !== undefined;
  const shownId = sessionId ?? input.threadKey;
  const sessionTitle =
    input.restoreTitle ??
    (launching ? launchTitle : startingRow?.title) ??
    input.sessions.find((session) => session.id === shownId)?.title ??
    "New conversation";
  return { launchTitle, launching, inThread, sessionTitle };
}

/**
 * Whether the working indicator shows: only until the answer itself starts
 * arriving, unless a tool is running again (a turn alternates prose and tools).
 */
export function isWorking(input: {
  turns: readonly Turn[];
  busy: boolean;
  loadingSession: boolean;
  toolRunning: boolean;
}): boolean {
  if (!input.busy || input.loadingSession) return false;
  if (input.toolRunning) return true;
  const newest = input.turns[input.turns.length - 1];
  return !(newest?.role === "agent" && newest.text.trim().length > 0);
}

/** The mode pill's option, never the same selector as the model pill. */
export function distinctMode(
  model: ConfigOption | undefined,
  mode: ConfigOption | undefined,
): ConfigOption | undefined {
  if (!mode) return undefined;
  return mode.id !== model?.id ? mode : undefined;
}

/** Where the reading area starts, before the nav has ever been measured. */
export function threadTopFor(
  insetTop: number,
  navHeight: number,
  fallbackNav: number,
  gap: number,
): number {
  return insetTop + (navHeight || fallbackNav) + gap;
}

export const STATUS_BAR_STYLE = { light: "dark", dark: "light" } as const;

function modelSelector(
  model: ConfigOption,
  level: ConfigOption | undefined,
  openPicker: (kind: "model" | "mode", anchor: ComposerAnchor) => void,
): ComposerSelector {
  const levelText = level ? `, ${valueName(level)}` : "";
  return {
    id: "model",
    value: "Model",
    label: `Model: ${valueName(model) ?? "Not reported"}${levelText}`,
    onPress: (anchor: ComposerAnchor) => openPicker("model", anchor),
  };
}

function modeSelector(
  mode: ConfigOption,
  openPicker: (kind: "model" | "mode", anchor: ComposerAnchor) => void,
): ComposerSelector {
  return {
    id: "mode",
    value: valueName(mode) ?? mode.name,
    label: `${mode.name}: ${valueName(mode) ?? "Not reported"}`,
    onPress: (anchor: ComposerAnchor) => openPicker("mode", anchor),
  };
}

function autopilotSelector(on: boolean, reviewing: boolean, toggle: () => void): ComposerSelector {
  return {
    id: "autopilot",
    value: reviewing ? "Reviewing…" : "Autopilot",
    label: reviewing ? "Autopilot, Ken is reviewing" : "Autopilot",
    toggle: { on },
    onPress: toggle,
  };
}

/** Home's first pill: which agent the next chat goes to. */
export function agentSelector(name: string, open: () => void): ComposerSelector {
  return { id: "agent", value: name, label: `Agent: ${name}`, onPress: open };
}

/** The composer's pills: model, then mode (not for GG agents), then autopilot. */
export function composerSelectors(input: {
  model: ConfigOption | undefined;
  mode: ConfigOption | undefined;
  level: ConfigOption | undefined;
  ggAgent: boolean;
  autopilotOffered: boolean;
  autopilotOn: boolean;
  autopilotReviewing: boolean;
  toggleAutopilot: () => void;
  openPicker: (kind: "model" | "mode", anchor: ComposerAnchor) => void;
}): ComposerSelector[] {
  const selectors: ComposerSelector[] = [];
  if (input.model) selectors.push(modelSelector(input.model, input.level, input.openPicker));
  if (input.mode && !input.ggAgent) selectors.push(modeSelector(input.mode, input.openPicker));
  if (input.autopilotOffered) {
    selectors.push(
      autopilotSelector(input.autopilotOn, input.autopilotReviewing, input.toggleAutopilot),
    );
  }
  return selectors;
}
