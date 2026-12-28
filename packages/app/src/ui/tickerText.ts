/**
 * What the chat's status line says, and the step list it drops down.
 *
 * Pure (no React Native) so `bun test` can read it: `Ticker.tsx` only draws.
 * Tool calls never reach the thread; this is the one place they are named.
 */
import type { Activity, ToolKind, ToolRun, TurnReceipt } from "../activity";

export type TickerTone = "agent" | "attention" | "dim";

export interface TickerStep {
  id: string;
  verb: string;
  target: string;
  state: "done" | "live" | "failed";
}

const VERBS: Record<ToolKind, string> = {
  read: "Read",
  edit: "Edit",
  delete: "Delete",
  move: "Move",
  search: "Search",
  execute: "Run",
  think: "Think",
  fetch: "Fetch",
  other: "Tool",
};

/** Agents title tools "Read cursors.ts"; the verb is already said, so drop it. */
function targetOf(tool: ToolRun, verb: string): string {
  const title = tool.title.trim();
  const [first = "", ...rest] = title.split(/\s+/);
  const lead = first.toLowerCase();
  if (rest.length > 0 && lead.startsWith(verb.toLowerCase().slice(0, 4))) return rest.join(" ");
  return title;
}

export function tickerSteps(activity: Activity): TickerStep[] {
  return activity.tools.map((tool) => {
    const verb = VERBS[tool.kind];
    const running = tool.status === "pending" || tool.status === "in_progress";
    return {
      id: tool.id,
      verb,
      target: targetOf(tool, verb),
      state: running ? "live" : tool.status === "failed" ? "failed" : "done",
    };
  });
}

export interface TickerInput {
  working: boolean;
  activity: Activity;
  /** What a pending permission or question asks, when one is open. */
  needs?: string;
  offline: boolean;
  project?: string;
  /** Uncommitted files, when the daemon reported them. */
  changes?: number;
  /** A goal's coordinator (Ken) speaking: his latest line, shown while idle. */
  say?: string;
}

export interface TickerLine {
  text: string;
  tone: TickerTone;
}

const stepLabel = (step: TickerStep) => (step.target ? `${step.verb} ${step.target}` : step.verb);

/** Priority: needs you, offline, working, ready. */
export function tickerLine(input: TickerInput): TickerLine {
  if (input.needs !== undefined) {
    const what = input.needs.trim();
    return { text: what ? `Needs you · ${what}` : "Needs you", tone: "attention" };
  }
  if (input.offline) return { text: "Offline · messages wait", tone: "dim" };
  if (input.working) {
    const recent = tickerSteps(input.activity).slice(-1).map(stepLabel);
    return { text: recent[0] ?? (input.activity.speaking ? "Writing" : "Thinking"), tone: "agent" };
  }
  const said = input.say?.trim();
  if (said) return { text: `Ken · ${said}`, tone: "agent" };
  const parts = ["Ready"];
  if (input.project) parts.push(input.project);
  if (input.changes !== undefined && input.changes > 0) parts.push(`${input.changes} changed`);
  return { text: parts.join(" · "), tone: "agent" };
}

export interface ReceiptPart {
  text: string;
  tone: "dim" | "plus" | "minus";
}

/** The finished turn in segments: what it touched, what failed, how long. */
export function receiptParts(receipt: TurnReceipt): ReceiptPart[] {
  const parts: ReceiptPart[] = [];
  if (receipt.tools > 0)
    parts.push({ text: `${receipt.tools} ${receipt.tools === 1 ? "step" : "steps"}`, tone: "dim" });
  // Not "+ok −failed": in a coding app a plus and a minus read as lines added
  // and removed, which the receipt doesn't know. Failures are named instead.
  if (receipt.failed > 0) parts.push({ text: `${receipt.failed} failed`, tone: "minus" });
  parts.push({ text: receipt.duration, tone: "dim" });
  return parts;
}

/** Splits a typed-on reveal of `shown` characters across the segments (with one-space gaps). */
export function revealParts(parts: ReceiptPart[], shown: number): ReceiptPart[] {
  const out: ReceiptPart[] = [];
  let left = shown;
  for (const [i, part] of parts.entries()) {
    const gap = i === 0 ? 0 : 1;
    left -= gap;
    if (left <= 0) break;
    out.push({ ...part, text: part.text.slice(0, left) });
    left -= part.text.length;
  }
  return out;
}

export const receiptLength = (parts: ReceiptPart[]) =>
  parts.reduce((sum, part, i) => sum + part.text.length + (i === 0 ? 0 : 1), 0);

/** The receipt read aloud. */
export const receiptText = (receipt: TurnReceipt) =>
  receiptParts(receipt)
    .map((part) => part.text)
    .join(" ");
