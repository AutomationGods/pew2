/**
 * Pure decisions behind the dev-only showcase harness (`Showcase.harness.tsx`),
 * kept free of React Native so `bun test` can load them.
 */

/** Which canned transcript a showcase view draws. */
export type ShowcaseTranscript = "stream" | "review" | "chat";

const TRANSCRIPTS: Record<string, ShowcaseTranscript> = {
  stream: "stream",
  review: "review",
  plan: "review",
};

export function transcriptFor(view: string): ShowcaseTranscript {
  return Object.hasOwn(TRANSCRIPTS, view) ? TRANSCRIPTS[view]! : "chat";
}

/** The review views carry GG's control strip and a queued message over the composer. */
export function showsReviewStrips(view: string): boolean {
  return transcriptFor(view) === "review";
}

/** The `stream` view starts empty; every other view shows the reply whole. */
export function initialStreamed(view: string, replyLength: number): number {
  return view === "stream" ? 0 : replyLength;
}

/** Six characters a tick, looping back to empty after a pause at the end. */
export function nextStreamed(n: number, replyLength: number): number {
  return n >= replyLength + 40 ? 0 : n + 6;
}

/** The reply as far as it has streamed. */
export function streamedText(reply: string, streamed: number): string {
  return reply.slice(0, Math.min(reply.length, streamed));
}

/** The thinking level shown: a tapped one wins, else the automatic run's step. */
export function thinkLevel(
  picked: number | undefined,
  step: number,
  path: readonly number[],
): number {
  if (picked !== undefined) return picked;
  return step < 0 ? 0 : path[step]!;
}
