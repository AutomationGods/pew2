/**
 * Pure decisions behind the main screen's nav (`ui/ScreenTopBar.tsx`), kept
 * free of React Native so `bun test` can load them.
 */
import type { Status } from "./daemonTypes";

/** The connection dot on the menu button; none while online. */
export const STATUS_DOT: Record<Status, "accent" | "danger" | undefined> = {
  online: undefined,
  connecting: "accent",
  offline: "danger",
};

/** The pause/resume control in a goal's nav, keyed on whether it is paused. */
export const GOAL_TOGGLE = {
  paused: { label: "Resume goal", glyph: "play", action: "resume" },
  running: { label: "Pause goal", glyph: "pause", action: "pause" },
} as const;

export function goalToggle(paused: boolean) {
  return paused ? GOAL_TOGGLE.paused : GOAL_TOGGLE.running;
}

/**
 * What sits beside the title: a goal's two controls, a new-conversation button
 * once a conversation is open, or settings on home.
 */
export function navAction(inGoal: boolean, inThread: boolean): "goal" | "new" | "settings" {
  if (inGoal) return "goal";
  return inThread ? "new" : "settings";
}

export function callLabel(sessionId: string | undefined): string {
  return sessionId ? "Talk to pew2 about this conversation" : "Talk to pew2";
}

/**
 * Whether the ticker shows. Only once there is a conversation (or one is being
 * reopened), and not while a reopening chat is still Pew alone on screen.
 */
export function showsTicker(input: {
  inThread: boolean;
  restoring: boolean;
  loadingSession: boolean;
  turnCount: number;
  holdingRestore: boolean;
}): boolean {
  if (!input.inThread && !input.restoring) return false;
  if (!input.restoring || !input.loadingSession) return true;
  return input.turnCount > 0 && !input.holdingRestore;
}

/** What the ticker says the agent is waiting on: an approval, else a question. */
export function tickerNeeds(
  permission: { title: string } | undefined,
  asking: boolean,
): string | undefined {
  if (permission) return permission.title;
  return asking ? "Question" : undefined;
}

export function isOffline(status: Status, unreachable: boolean | undefined): boolean {
  return status !== "online" || Boolean(unreachable);
}

/** A goal's crew state, when its row should show: in a goal, not while reopening. */
export function crewState<S>(
  inGoal: boolean,
  state: S | undefined,
  restoring: boolean,
): S | undefined {
  if (!inGoal || restoring) return undefined;
  return state || undefined;
}
