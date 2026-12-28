/**
 * What home shows: the chat that is waiting on you, the ones still working,
 * and the rest. Pure, so `bun test` can load it; `ui/HomeBoard.tsx` draws it.
 */
import type { PermissionRequest, Turn } from "./daemonTypes";
import type { DrawerRow } from "./historyMetadata";
import { folderName } from "./projectFolder";

const MAX_EARLIER = 6;

export interface PlanProgress {
  done: number;
  total: number;
}

export interface WaitingChat {
  id: string;
  title: string;
  project?: string;
  /** The agent's display name. */
  agent?: string;
  /** An approval that can be answered from here. */
  permission?: PermissionRequest;
  /** A question, answered inside the chat. */
  question?: string;
}

export interface WorkingChat {
  id: string;
  title: string;
  project?: string;
  progress?: PlanProgress;
}

export interface EarlierChat {
  id: string;
  title: string;
  project?: string;
  startedAt: number;
  unread: boolean;
}

export interface HomeBoard {
  waiting: WaitingChat[];
  working: WorkingChat[];
  earlier: EarlierChat[];
}

/** How far the newest plan in a transcript has got; none without a plan. */
export function planProgress(turns: readonly Pick<Turn, "plan">[]): PlanProgress | undefined {
  for (let i = turns.length - 1; i >= 0; i--) {
    const plan = turns[i]?.plan;
    if (!plan || plan.length === 0) continue;
    return {
      done: plan.filter((entry) => entry.status === "completed").length,
      total: plan.length,
    };
  }
  return undefined;
}

/** "Step 3 of 5": the step under way, which is one past the finished ones. */
export function progressLabel(progress: PlanProgress | undefined): string {
  if (!progress) return "Working";
  return `Step ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`;
}

export function buildHomeBoard(input: {
  rows: readonly DrawerRow[];
  /** First open question per session id. */
  questions: Readonly<Record<string, string | undefined>>;
  progress: Readonly<Record<string, PlanProgress | undefined>>;
  agentName: (providerId: string) => string | undefined;
}): HomeBoard {
  const board: HomeBoard = { waiting: [], working: [], earlier: [] };
  for (const row of input.rows) {
    const chat = {
      id: row.id,
      title: row.title || "Untitled",
      project: folderName(row.cwd) ?? row.folder,
    };
    const question = input.questions[row.id];
    if (row.permission || question !== undefined) {
      board.waiting.push({
        ...chat,
        agent: input.agentName(row.providerId),
        permission: row.permission,
        question,
      });
    } else if (row.busy) {
      board.working.push({ ...chat, progress: input.progress[row.id] });
    } else {
      board.earlier.push({ ...chat, startedAt: row.startedAt, unread: row.unread === true });
    }
  }
  // An unread reply must not fall off the end behind chats already seen.
  board.earlier.sort((a, b) => Number(b.unread) - Number(a.unread) || b.startedAt - a.startedAt);
  board.earlier = board.earlier.slice(0, MAX_EARLIER);
  return board;
}

export const isEmptyBoard = (board: HomeBoard) =>
  board.waiting.length + board.working.length + board.earlier.length === 0;

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const count = (n: number) => `${WORDS[n] ?? n} ${n === 1 ? "chat is" : "chats are"}`;

/** The headline, on two lines so it breaks where it reads best. */
export function homeHeadline(board: Pick<HomeBoard, "waiting" | "working">): string {
  if (board.waiting.length > 0) return `${count(board.waiting.length)}\nwaiting for you`;
  if (board.working.length > 0) return `${count(board.working.length)}\nworking`;
  // Never an all-clear: the daemon reports a stopped chat only to a phone that
  // has already seen it, so after a cold start one may be waiting unseen.
  return "Pick up where\nyou left off";
}

/** "GG Coder in storewren wants your OK for this". */
export function waitingLine(chat: WaitingChat): string {
  const who = [chat.agent ?? "The agent", chat.project && `in ${chat.project}`]
    .filter(Boolean)
    .join(" ");
  return chat.permission ? `${who} wants your OK for this` : `${who} has a question`;
}
