import { expect, test } from "bun:test";
import {
  buildHomeBoard,
  homeHeadline,
  isEmptyBoard,
  planProgress,
  progressLabel,
  waitingLine,
} from "./homeBoard";
import type { DrawerRow } from "./historyMetadata";

const row = (id: string, extra: Partial<DrawerRow> = {}): DrawerRow => ({
  id,
  providerId: "ggcoder",
  title: `Chat ${id}`,
  startedAt: 1,
  cwd: "/code/storewren",
  folder: undefined,
  messageCount: 2,
  busy: false,
  unread: false,
  permission: undefined,
  ...extra,
});
const permission = {
  requestId: "r1",
  title: "npm test",
  options: [{ optionId: "allow", name: "Allow" }],
};
const build = (rows: DrawerRow[], extra: Partial<Parameters<typeof buildHomeBoard>[0]> = {}) =>
  buildHomeBoard({ rows, questions: {}, progress: {}, agentName: () => "GG Coder", ...extra });

test("a chat appears once, and waiting outranks working", () => {
  const board = build([row("a", { busy: true, permission }), row("b", { busy: true }), row("c")]);
  expect(board.waiting.map((c) => c.id)).toEqual(["a"]);
  expect(board.working.map((c) => c.id)).toEqual(["b"]);
  expect(board.earlier.map((c) => c.id)).toEqual(["c"]);
});

test("an open question waits on you even without a permission", () => {
  const [chat] = build([row("a", { busy: true })], { questions: { a: "Which database?" } }).waiting;
  expect(chat?.question).toBe("Which database?");
  expect(waitingLine(chat!)).toBe("GG Coder in storewren has a question");
});

test("unread replies stay on the board when there are more chats than it shows", () => {
  const rows = Array.from({ length: 9 }, (_, i) =>
    row(`${i}`, { startedAt: 100 - i, unread: i === 8 }),
  );
  const { earlier } = build(rows);
  expect(earlier).toHaveLength(6);
  expect(earlier[0]?.id).toBe("8");
});

test("the headline counts what is waiting, then working, then says so when nothing is", () => {
  expect(homeHeadline(build([row("a", { permission })]))).toBe("One chat is\nwaiting for you");
  expect(homeHeadline(build([row("a", { permission }), row("b", { permission })]))).toBe(
    "Two chats are\nwaiting for you",
  );
  expect(homeHeadline(build([row("a", { busy: true })]))).toBe("One chat is\nworking");
  expect(homeHeadline(build([row("a")]))).toBe("Pick up where\nyou left off");
  expect(isEmptyBoard(build([]))).toBe(true);
});

test("progress reads the newest plan and never passes its end", () => {
  const plan = (statuses: ("completed" | "pending")[]) => ({
    plan: statuses.map((status) => ({ content: "x", status })),
  });
  expect(
    planProgress([plan(["pending"]), {}, plan(["completed", "completed", "pending"])]),
  ).toEqual({ done: 2, total: 3 });
  expect(planProgress([{}])).toBeUndefined();
  expect(progressLabel({ done: 2, total: 5 })).toBe("Step 3 of 5");
  expect(progressLabel({ done: 5, total: 5 })).toBe("Step 5 of 5");
  expect(progressLabel(undefined)).toBe("Working");
});
