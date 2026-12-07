import { describe, expect, test } from "bun:test";
import {
  initialStreamed,
  nextStreamed,
  showsReviewStrips,
  streamedText,
  thinkLevel,
  transcriptFor,
} from "./showcasePolicy";

describe("transcriptFor", () => {
  test("stream, the review pair, and chat for everything else", () => {
    expect(transcriptFor("stream")).toBe("stream");
    expect(transcriptFor("review")).toBe("review");
    expect(transcriptFor("plan")).toBe("review");
    for (const view of ["chat", "home", "ask", "goal", "think", "", "toString"]) {
      expect(transcriptFor(view)).toBe("chat");
    }
  });
});

describe("showsReviewStrips", () => {
  test("only the review and plan views", () => {
    expect(showsReviewStrips("review")).toBe(true);
    expect(showsReviewStrips("plan")).toBe(true);
    expect(showsReviewStrips("stream")).toBe(false);
    expect(showsReviewStrips("chat")).toBe(false);
  });
});

describe("streaming", () => {
  test("only the stream view starts empty", () => {
    expect(initialStreamed("stream", 50)).toBe(0);
    expect(initialStreamed("chat", 50)).toBe(50);
  });
  test("advances six at a time, then loops after a pause", () => {
    expect(nextStreamed(0, 50)).toBe(6);
    expect(nextStreamed(89, 50)).toBe(95);
    expect(nextStreamed(90, 50)).toBe(0);
    expect(nextStreamed(120, 50)).toBe(0);
  });
  test("never shows past the end of the reply", () => {
    expect(streamedText("hello", 0)).toBe("");
    expect(streamedText("hello", 3)).toBe("hel");
    expect(streamedText("hello", 99)).toBe("hello");
  });
});

describe("thinkLevel", () => {
  const path = [1, 2, 3];
  test("a tapped level wins, even off", () => {
    expect(thinkLevel(4, 1, path)).toBe(4);
    expect(thinkLevel(0, 1, path)).toBe(0);
  });
  test("before the run starts it shows off, then follows the path", () => {
    expect(thinkLevel(undefined, -1, path)).toBe(0);
    expect(thinkLevel(undefined, 0, path)).toBe(1);
    expect(thinkLevel(undefined, 2, path)).toBe(3);
  });
});
